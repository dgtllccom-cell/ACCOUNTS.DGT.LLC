import { NextRequest } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope, authorizeLogistics } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { withLocalPg } from "@/lib/db/local-postgres";
import { SALES_OPTION_KINDS } from "@/lib/sales/booking-options";

const KINDS = ["quantity_name", "divide_type", "price_type", "quality_detail",
  "sales_payment_type", "sales_payment_method", "sales_payment_condition", "container_type", "container_size", "sales_unit",
  // P/S Journal → Transfer form lists (owner 23-Dec-2026, migration 20261290)
  "transfer_destination", "expense_bill_type", "next_action",
  // Booking forms: Purchase + Sales share these lists
  "payment_condition", "payment_method", "send_receive_term", "container_name", "truck_name",
  // Transport entries (BL, Truck, Air, Train): migration 20261303
  "booking_company_type", "booking_company", "vessel_name", "transport_company", "airline", "rail_operator", "truck_type",
  // Customer Order: movement scenarios under each Operation Type
  "order_type_import", "order_type_export", "order_type_transit", "order_type_in_transit", "order_type_re_export", "order_type_domestic"] as const;
const BOOKING_OPTION_KINDS: readonly string[] = ["payment_condition", "payment_method", "send_receive_term", "container_name", "truck_name", "container_size", "price_type", "quality_detail", "quantity_name", "divide_type"];
const TRANSFER_OPTION_KINDS: readonly string[] = ["transfer_destination", "expense_bill_type", "next_action"];
const ENTRY_OPTION_KINDS: readonly string[] = ["booking_company_type", "booking_company", "vessel_name", "transport_company", "airline", "rail_operator", "truck_type"];
/** Read and added to from the customer order form by the users who write customer orders. */
const ORDER_OPTION_KINDS: readonly string[] = [...KINDS.filter((k) => k.startsWith("order_type_")), "quantity_name", "quality_detail", "container_size", "container_type", "price_type", "divide_type", ...ENTRY_OPTION_KINDS];
type Kind = (typeof KINDS)[number];
const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

/** The Sales Booking lists may also be read and added to by the users who write sales bookings. */
function authorizeOptions(session: Awaited<ReturnType<typeof requireErpSession>>, kind: Kind | null, action: "read" | "create") {
  if (kind && SALES_OPTION_KINDS.includes(kind)) {
    try { authorizeApiScope(session, { resource: "sales", action: action === "read" ? "read" : "update" }); return; } catch { /* settings permission below */ }
  }
  // Purchase Booking users read and add to the booking pick-lists from the form itself.
  if (kind && BOOKING_OPTION_KINDS.includes(kind)) {
    try { authorizeApiScope(session, { resource: "purchases", action: action === "read" ? "read" : "update" }); return; } catch { /* settings permission below */ }
  }
  if (kind && ORDER_OPTION_KINDS.includes(kind)) {
    try { authorizeApiScope(session, { resource: "shipping_records", action: action === "read" ? "read" : "update" }); return; } catch { /* settings permission below */ }
  }
  // The transfer form's lists may be read and added to by the users who transfer loads in the P/S Journal.
  if (kind && TRANSFER_OPTION_KINDS.includes(kind)) {
    try { authorizeLogistics(session, { action: action === "read" ? "read" : "update" }); return; } catch { /* settings permission below */ }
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
