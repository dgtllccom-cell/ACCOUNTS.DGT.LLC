import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { ErpPermissionError, hasRolePermission } from "@/lib/permissions/middleware";

const bad = (error: string, status = 400) => new Response(JSON.stringify({ error }), { status, headers: { "Content-Type": "application/json" } });
const mapRow = (r: any) => ({ id: r.id, countryId: r.country_id, name: r.name, isActive: r.is_active });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bank names are a plain pick-list (no account data): any signed-in user reads and adds; only Settings editors change or switch off. */
export async function GET(request: NextRequest) {
  try {
    await requireErpSession();
    const countryId = request.nextUrl.searchParams.get("countryId");
    const all = request.nextUrl.searchParams.get("all") === "1";
    if (countryId && !UUID.test(countryId)) return bad("Invalid countryId");
    const rows = await withLocalPg(async (sql) => sql`
      select id, country_id, name, is_active from public.bank_name_masters
      where deleted_at is null
        ${countryId ? sql`and country_id = ${countryId}::uuid` : sql``}
        ${all ? sql`` : sql`and is_active = true`}
      order by lower(name)`);
    return apiOk({ banks: (rows as any[]).map(mapRow) });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { countryId, name } - adds the bank name, or returns the one already there (so a form's "New bank" is safe to repeat). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json();
    const name = String(body?.name ?? "").trim().replace(/\s+/g, " ");
    const countryId = String(body?.countryId ?? "");
    if (!name || name.length > 120) return bad("name required");
    if (!UUID.test(countryId)) return bad("countryId required");
    if (!session.isSuperAdmin && session.countryIds?.length && !session.countryIds.includes(countryId)) {
      throw new ErpPermissionError("Not authorized for this country");
    }
    const result = await withLocalPg(async (sql) => {
      const inserted = await sql`
        insert into public.bank_name_masters (country_id, name, created_by)
        values (${countryId}::uuid, ${name}, ${session.userId ? sql`${session.userId}::uuid` : null})
        on conflict (country_id, lower(name)) where deleted_at is null do nothing
        returning id, country_id, name, is_active`;
      if (inserted[0]) return { row: inserted[0], created: true };
      const existing = await sql`select id, country_id, name, is_active from public.bank_name_masters
        where country_id = ${countryId}::uuid and lower(name) = lower(${name}) and deleted_at is null limit 1`;
      return { row: existing[0], created: false };
    });
    if (!result?.row) throw new Error("Bank name could not be saved.");
    return apiOk({ bank: mapRow(result.row), created: result.created }, { status: result.created ? 201 : 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH { id, isActive?, name? } - Settings editors only. */
export async function PATCH(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!(session.isSuperAdmin || hasRolePermission(session, "settings", "update"))) throw new ErpPermissionError("Missing permission: settings:update");
    const body = await request.json();
    if (!UUID.test(String(body?.id ?? ""))) return bad("id required");
    const name = body.name === undefined ? null : String(body.name).trim().replace(/\s+/g, " ");
    if (name !== null && !name) return bad("name required");
    const rows = await withLocalPg(async (sql) => sql`
      update public.bank_name_masters set
        name = coalesce(${name}, name),
        is_active = coalesce(${typeof body.isActive === "boolean" ? body.isActive : null}::boolean, is_active),
        updated_at = now()
      where id = ${body.id}::uuid and deleted_at is null
      returning id, country_id, name, is_active`);
    if (!rows?.[0]) return bad("Not found", 404);
    return apiOk({ bank: mapRow(rows[0]) });
  } catch (error) {
    return handleApiError(error);
  }
}
