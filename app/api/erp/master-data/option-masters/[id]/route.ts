import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { normalizeOptionText } from "@/lib/master-data/option-master-normalize";

const notFound = () => new Response(JSON.stringify({ error: "Record not found" }), { status: 404, headers: { "Content-Type": "application/json" } });

/** PATCH { name?, kgPerUnit?, isActive?, sortOrder? } — the stored code never changes (bill lines already carry it). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "product_units", action: "update" });
    const body = await request.json();
    const id = (await params).id;
    const normalizedName = typeof body.name === "string" ? normalizeOptionText(body.name) : "";
    const row = await withLocalPg(async (sql) => {
      if (normalizedName) {
        const dup = await sql`
          SELECT id FROM public.erp_option_masters
          WHERE kind = (SELECT kind FROM public.erp_option_masters WHERE id = ${id}::uuid AND deleted_at IS NULL)
            AND id <> ${id}::uuid
            AND deleted_at IS NULL
            AND lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = lower(${normalizedName})
          LIMIT 1
        `;
        if (dup[0]) return { duplicate: true as const };
      }
      const rows = await sql`
        UPDATE public.erp_option_masters SET
          name = COALESCE(${normalizedName || null}, name),
          kg_per_unit = CASE WHEN kind = 'divide_type' AND ${body.kgPerUnit !== undefined} THEN ${Number(body.kgPerUnit) > 0 ? Number(body.kgPerUnit) : null} ELSE kg_per_unit END,
          is_active = COALESCE(${typeof body.isActive === "boolean" ? body.isActive : null}, is_active),
          sort_order = COALESCE(${Number.isFinite(Number(body.sortOrder)) && body.sortOrder !== undefined ? Number(body.sortOrder) : null}, sort_order),
          updated_at = now()
        WHERE id = ${id}::uuid AND deleted_at IS NULL
        RETURNING id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
      `;
      return rows[0] ? { duplicate: false as const, row: rows[0] } : null;
    });
    if (!row) return notFound();
    if (row.duplicate) {
      return new Response(JSON.stringify({ error: "An option with this name already exists in this category." }), { status: 409, headers: { "Content-Type": "application/json" } });
    }
    const saved = row.row;
    return apiOk({ option: { id: saved.id, kind: saved.kind, code: saved.code, name: saved.name, kgPerUnit: saved.kg_per_unit === null ? null : Number(saved.kg_per_unit), sortOrder: saved.sort_order, isSystem: saved.is_system, isActive: saved.is_active } });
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
