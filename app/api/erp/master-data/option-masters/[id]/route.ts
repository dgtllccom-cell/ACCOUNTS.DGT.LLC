import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";

const notFound = () => new Response(JSON.stringify({ error: "Record not found" }), { status: 404, headers: { "Content-Type": "application/json" } });

/** PATCH { name?, kgPerUnit?, isActive?, sortOrder? } — the stored code never changes (bill lines already carry it). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "product_units", action: "update" });
    const body = await request.json();
    const id = (await params).id;
    const row = await withLocalPg(async (sql) => {
      const rows = await sql`
        UPDATE public.erp_option_masters SET
          name = COALESCE(${typeof body.name === "string" && body.name.trim() ? body.name.trim() : null}, name),
          kg_per_unit = CASE WHEN kind = 'divide_type' AND ${body.kgPerUnit !== undefined} THEN ${Number(body.kgPerUnit) > 0 ? Number(body.kgPerUnit) : null} ELSE kg_per_unit END,
          is_active = COALESCE(${typeof body.isActive === "boolean" ? body.isActive : null}, is_active),
          sort_order = COALESCE(${Number.isFinite(Number(body.sortOrder)) && body.sortOrder !== undefined ? Number(body.sortOrder) : null}, sort_order),
          updated_at = now()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
      `;
      return rows[0] || null;
    });
    if (!row) return notFound();
    return apiOk({ option: { id: row.id, kind: row.kind, code: row.code, name: row.name, kgPerUnit: row.kg_per_unit === null ? null : Number(row.kg_per_unit), sortOrder: row.sort_order, isSystem: row.is_system, isActive: row.is_active } });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE — soft delete; built-in (system) options can only be deactivated, not removed. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "product_units", action: "delete" });
    const id = (await params).id;
    const ok = await withLocalPg(async (sql) => {
      const rows = await sql`
        UPDATE public.erp_option_masters SET deleted_at = now(), updated_at = now()
        WHERE id = ${id}::uuid AND deleted_at IS NULL AND is_system = false RETURNING id
      `;
      return rows.length > 0;
    });
    if (!ok) return new Response(JSON.stringify({ error: "Built-in options cannot be deleted; switch them off instead." }), { status: 409, headers: { "Content-Type": "application/json" } });
    return apiOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
