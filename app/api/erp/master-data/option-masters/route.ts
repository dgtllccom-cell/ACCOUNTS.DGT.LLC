import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";

const KINDS = [
  "quantity_name",
  "divide_type",
  "price_type",
  "quality_detail",
  "payment_condition",
  "payment_method",
  "send_receive_term",
  "ship_type",
  "truck_name",
  "print_currency",
] as const;
type Kind = (typeof KINDS)[number];
const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

const mapRow = (r: any) => ({
  id: r.id, kind: r.kind, code: r.code, name: r.name,
  kgPerUnit: r.kg_per_unit === null ? null : Number(r.kg_per_unit),
  sortOrder: r.sort_order, isSystem: r.is_system, isActive: r.is_active,
});

/** GET ?kind=quantity_name|divide_type|price_type[&all=1] — active options (all=1 also lists inactive, for Settings). */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "product_units", action: "read" });
    const kind = request.nextUrl.searchParams.get("kind");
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
    authorizeApiScope(session, { resource: "product_units", action: "create" });
    const body = await request.json();
    if (!isKind(body.kind)) return new Response(JSON.stringify({ error: "Invalid kind" }), { status: 400, headers: { "Content-Type": "application/json" } });
    const name = String(body.name ?? "").trim();
    const code = String(body.code ?? name).trim();
    if (!name || !code) return new Response(JSON.stringify({ error: "name required" }), { status: 400, headers: { "Content-Type": "application/json" } });
    const kg = body.kind === "divide_type" && Number(body.kgPerUnit) > 0 ? Number(body.kgPerUnit) : null;
    const row = await withLocalPg(async (sql) => {
      const inserted = await sql`
        INSERT INTO public.erp_option_masters (kind, code, name, kg_per_unit, created_by)
        VALUES (${body.kind}, ${code}, ${name}, ${kg}, ${session.userId ? sql`${session.userId}::uuid` : null})
        ON CONFLICT (kind, lower(code)) WHERE deleted_at IS NULL DO NOTHING
        RETURNING id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
      `;
      if (inserted[0]) return { row: inserted[0], created: true };
      const existing = await sql`
        SELECT id, kind, code, name, kg_per_unit, sort_order, is_system, is_active
        FROM public.erp_option_masters WHERE kind = ${body.kind} AND lower(code) = lower(${code}) AND deleted_at IS NULL LIMIT 1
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
