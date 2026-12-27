import { NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";
import { invalidIdErrorOf, rethrowIfNextControlFlow } from "@/lib/api/response";
import { ErpPermissionError } from "@/lib/permissions/middleware";

// withLocalPg, not the RLS-gated Supabase admin client — see ../route.ts for the root cause.

const TEXT = [
  "truck_serial", "truck_number", "truck_name", "registration_number", "truck_type", "make", "model",
  "color", "fuel_type", "chassis_number", "engine_number", "capacity", "owner_name", "owner_mobile",
  "transport_company", "driver_name", "driver_mobile", "driver_cnic_passport", "driver_address", "notes",
];
const DRIVER_GEO = ["driver_country_id", "driver_state_province_id", "driver_district_id", "driver_city_id"] as const;
const geoId = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim()) ? v.trim() : null);
const DATES = ["registration_expiry_date", "insurance_expiry_date", "driver_docs_expiry_date"];

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;

    const data = await withLocalPg(async (sql) => {
      const rows = await sql`
        select t.*,
               owner.customer_name as owner_display_name, owner.mobile as owner_display_mobile,
               t.owner_cnic_passport as owner_display_cnic, owner.address as owner_display_address,
               driver.customer_name as driver_display_name, driver.mobile as driver_display_mobile,
               transporter.customer_name as transporter_display_name, transporter.mobile as transporter_display_mobile,
               company.name as company_display_name, company.company_code as company_display_code,
               company.country_id as company_display_country_id
        from public.trucks t
        left join public.customers owner on owner.id = t.owner_person_id
        left join public.customers driver on driver.id = t.driver_person_id
        left join public.customers transporter on transporter.id = t.transporter_person_id
        left join public.companies company on company.id = t.transport_company_id
        where t.id = ${id}::uuid and t.deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (!data) return NextResponse.json({ error: "Truck not found." }, { status: 404 });

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "read",
      countryId: (data as any).country_id,
      countryBranchId: (data as any).country_branch_id,
      cityBranchId: (data as any).city_branch_id
    });

    return NextResponse.json({ truck: data });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    const invalid = await invalidIdErrorOf(err);
    if (invalid) return NextResponse.json({ error: invalid.message, code: invalid.code }, { status: 400 });
    if (err instanceof ErpPermissionError) return NextResponse.json({ error: err.message }, { status: 403 });
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    const body = await req.json();

    const existing = await withLocalPg(async (sql) => {
      const rows = await sql`
        select country_id, country_branch_id, city_branch_id
        from public.trucks where id = ${id}::uuid and deleted_at is null limit 1
      `;
      return rows[0] ?? null;
    });
    if (!existing) return NextResponse.json({ error: "Truck not found." }, { status: 404 });

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "update",
      countryId: (existing as any).country_id,
      countryBranchId: (existing as any).country_branch_id,
      cityBranchId: (existing as any).city_branch_id
    });

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const f of TEXT) if (body[f] !== undefined) patch[f] = body[f] === "" || body[f] === null ? null : String(body[f]).trim();
    for (const d of DATES) if (body[d] !== undefined) patch[d] = body[d] || null;
    if (body.manufacturing_year !== undefined) patch.manufacturing_year = body.manufacturing_year ? Number(body.manufacturing_year) : null;
    if (body.registration_country_id !== undefined) patch.registration_country_id = body.registration_country_id ?? null;
    if (body.base_state_province_id !== undefined) patch.base_state_province_id = body.base_state_province_id ?? null;
    if (body.base_district_id !== undefined) patch.base_district_id = body.base_district_id ?? null;
    if (body.base_city_id !== undefined) patch.base_city_id = body.base_city_id ?? null;
    // temporary driver's physical address: Location Management ids only — never the truck's country/branch scope
    for (const k of DRIVER_GEO) if (body[k] !== undefined) patch[k] = geoId(body[k]);
    if (body.status !== undefined && ["active", "inactive", "suspended", "expired"].includes(body.status)) patch.status = body.status;
    if (body.registration_kind !== undefined && ["permanent", "temporary"].includes(body.registration_kind)) patch.registration_kind = body.registration_kind;
    if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active);
    if (body.owner_person_id !== undefined) patch.owner_person_id = body.owner_person_id || null;
    if (body.driver_person_id !== undefined) patch.driver_person_id = body.driver_person_id || null;
    if (body.transport_company_id !== undefined) patch.transport_company_id = body.transport_company_id || null;
    if (body.transporter_person_id !== undefined) patch.transporter_person_id = body.transporter_person_id || null;

    const updateTruck = (pt: Record<string, unknown>) => withLocalPg(async (sql) => {
      const rows = await sql`
        update public.trucks set ${sql(pt as any)}
        where id = ${id}::uuid and deleted_at is null
        returning id, country_id, country_branch_id, city_branch_id, super_admin_serial, country_serial,
                  branch_serial, entry_serial, truck_serial, truck_number, truck_name, registration_number,
                  registration_country_id, truck_type, make, model, manufacturing_year, color, fuel_type,
                  chassis_number, engine_number, capacity, owner_name, owner_mobile, owner_person_id,
                  transport_company, transport_company_id, transporter_person_id, driver_name, driver_mobile, driver_cnic_passport,
                  driver_person_id, registration_expiry_date, insurance_expiry_date, driver_docs_expiry_date,
                  base_state_province_id, base_district_id, base_city_id, driver_country_id, driver_state_province_id, driver_district_id, driver_city_id, driver_address, status, notes, is_active,
                  created_at, updated_at
      `;
      return rows[0];
    });
    let data: any;
    try { data = await updateTruck(patch); } catch (e: any) {
      // registration_kind column not migrated yet: save the rest of the edit
      if ("registration_kind" in patch && (e?.code === "42703" || /registration_kind/.test(String(e?.message)))) { const { registration_kind: _k, ...rest } = patch; data = await updateTruck(rest); } else throw e;
    }

    if (!data) return NextResponse.json({ error: "Truck not found." }, { status: 404 });

    if (patch.driver_name !== undefined || patch.owner_name !== undefined) {
      void saveVerifiedEnterpriseRecordTranslations({
        recordTable: "trucks",
        recordId: id,
        originalLanguage: session.preferredLanguage ?? "en",
        fields: [
          { fieldName: "driver_name", value: String((data as any).driver_name ?? ""), mode: "transliterate" },
          { fieldName: "owner_name", value: String((data as any).owner_name ?? ""), mode: "transliterate" }
        ],
        actorId: session.userId,
        source: "auto"
      });
    }

    return NextResponse.json({ truck: data });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;

    const existing = await withLocalPg(async (sql) => {
      const rows = await sql`
        select country_id, country_branch_id, city_branch_id
        from public.trucks where id = ${id}::uuid and deleted_at is null limit 1
      `;
      return rows[0] ?? null;
    });
    if (!existing) return NextResponse.json({ error: "Truck not found." }, { status: 404 });

    authorizeApiScope(session, {
      resource: "shipping_records",
      action: "delete",
      countryId: (existing as any).country_id,
      countryBranchId: (existing as any).country_branch_id,
      cityBranchId: (existing as any).city_branch_id
    });

    await withLocalPg(async (sql) => {
      await sql`
        update public.trucks
        set deleted_at = now(), updated_at = now(), is_active = false
        where id = ${id}::uuid and deleted_at is null
      `;
    });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
