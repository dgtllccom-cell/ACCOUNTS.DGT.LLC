import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { normalizeOptionText } from "@/lib/master-data/option-master-normalize";
import { SALES_OPTION_KINDS } from "@/lib/sales/booking-options";

const KINDS = ["quantity_name", "divide_type", "price_type", "quality_detail",
  "sales_payment_type", "sales_payment_method", "sales_payment_condition", "container_type", "container_size", "sales_unit"] as const;
type Kind = (typeof KINDS)[number];
const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

/** The Sales Booking lists may also be read and added to by the users who write sales bookings. */
function authorizeOptions(session: Awaited<ReturnType<typeof requireErpSession>>, kind: Kind | null, action: "read" | "create") {
  if (kind && SALES_OPTION_KINDS.includes(kind)) {
    try { authorizeApiScope(session, { resource: "sales", action: action === "read" ? "read" : "update" }); return; } catch { /* settings permission below */ }
  }
  authorizeApiScope(session, { resource: "product_units", action });
}

const mapRow = (r: any) => ({
  id: r.id, kind: r.kind, code: r.code, name: r.name,
  kgPerUnit: r.kg_per_unit === null ? null : Number(r.kg_per_unit),
  sortOrder: r.sort_order, isSystem: r.is_system, isActive: r.is_active,
});

/** GET ?kind=quantity_name|divide_type|price_type[&all=1] — active options (all=1 also lists inactive, for Settings). */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const kind = request.nextUrl.searchParams.get("kind");
    authorizeOptions(session, isKind(kind) ? kind : null, "read");
    const all = request.nextUrl.searchParams.get("all") === "1";
    if (kind && !isKind(kind)) return apiOk({ options: [] });
    const rows = await withLocalPg(async (sql) => sql`
      SELECT id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
      FROM public.erp_option_masters
      WHERE deleted_at IS NULL
        ${kind ? sql`AND kind = ${kind}` : sql``}
        ${all ? sql`` : sql`AND is_active = true`}
      ORDER BY kind, sort_order, lower(name)
    `);
    return apiOk({ options: (rows as any[]).map(mapRow) });
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST { kind, name, code?, kgPerUnit? } — creates the option, or returns the one that already exists (so a form can "add new" safely). */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json();
    authorizeOptions(session, isKind(body?.kind) ? body.kind : null, "create");
    if (!isKind(body.kind)) return new Response(JSON.stringify({ error: "Invalid kind" }), { status: 400, headers: { "Content-Type": "application/json" } });
    const name = normalizeOptionText(body.name);
    const code = normalizeOptionText(body.code ?? name);
    if (!name || !code) return new Response(JSON.stringify({ error: "name required" }), { status: 400, headers: { "Content-Type": "application/json" } });
    const kg = body.kind === "divide_type" && Number(body.kgPerUnit) > 0 ? Number(body.kgPerUnit) : null;
    const row = await withLocalPg(async (sql) => {
      // Check normalized duplicate on either code or name (case-insensitive, collapsed spaces)
      const existingBefore = await sql`
        SELECT id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
        FROM public.erp_option_masters
        WHERE kind = ${body.kind}
          AND deleted_at IS NULL
          AND (
            lower(regexp_replace(btrim(code), '\\s+', ' ', 'g')) = lower(${code})
            OR lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = lower(${name})
          )
        LIMIT 1
      `;
      if (existingBefore[0]) return { row: existingBefore[0], created: false };

      const inserted = await sql`
        INSERT INTO public.erp_option_masters (kind, code, name, kg_per_unit, created_by)
        VALUES (${body.kind}, ${code}, ${name}, ${kg}, ${session.userId ? sql`${session.userId}::uuid` : null})
        ON CONFLICT DO NOTHING
        RETURNING id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
      `;
      if (inserted[0]) return { row: inserted[0], created: true };
      const existing = await sql`
        SELECT id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
        FROM public.erp_option_masters
        WHERE kind = ${body.kind}
          AND deleted_at IS NULL
          AND (
            lower(regexp_replace(btrim(code), '\\s+', ' ', 'g')) = lower(${code})
            OR lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = lower(${name})
          )
        LIMIT 1
      `;
      return { row: existing[0], created: false };
    });
    const saved = row?.row;
    if (!row || !saved) throw new Error("Option could not be saved.");
    return apiOk({ option: mapRow(saved), created: row.created }, { status: row.created ? 201 : 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
