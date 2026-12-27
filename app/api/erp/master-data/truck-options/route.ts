import { NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { rethrowIfNextControlFlow } from "@/lib/api/response";

/**
 * Truck Registration master-data dropdown options (truck_type, make, color,
 * fuel_type, document_type, contract_type) — backs the "Truck Registration"
 * wizard's Fuel Type / Color / Make / Truck Type / Document Type / Contract
 * Type dropdowns.
 *
 * Root-cause fix: this route did not exist (the directory was empty), so
 * every one of those dropdowns silently rendered with zero options ("--"
 * only) — not a translation or scope problem, a missing endpoint. Reads
 * `erp_truck_master_options` (migration 20260805_multilingual_truck_master.sql),
 * a global (not country/branch-scoped) 5-language lookup table.
 *
 * Uses withLocalPg (raw SQL) rather than the typed Supabase admin client:
 * erp_truck_master_options is brand new and isn't in the generated
 * lib/supabase/types.ts Database type yet, which the strict typed client
 * would reject at compile time.
 */
export async function GET() {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "shipping_records", action: "read" });

    const options = await withLocalPg(async (sql) => {
      return sql`
        select id, category, code, name_en, name_ur, name_ar, name_fa, name_ps, sort_order
        from public.erp_truck_master_options
        where is_active = true
        order by category asc, sort_order asc;
      `;
    });

    return NextResponse.json({ options: options || [] });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message || "Failed to load truck options" }, { status: 500 });
  }
}

/** Adds a truck type ("+ New" in the customer order), or returns the one that already exists. Truck Registration shows it too. */
export async function POST(req: Request) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const body = await req.json().catch(() => null);
    const name = String(body?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    if (body?.category !== "truck_type" || name.length < 2) return NextResponse.json({ error: "Write the name of the truck type." }, { status: 400 });
    const code = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "") || `type_${Date.now()}`;
    const option = await withLocalPg(async (sql) => {
      const [had] = await sql`select id, code, name_en, name_ur, name_ar, name_fa, name_ps from public.erp_truck_master_options where category = 'truck_type' and (code = ${code} or lower(name_en) = lower(${name})) limit 1`;
      if (had) {
        await sql`update public.erp_truck_master_options set is_active = true where id = ${had.id} and is_active = false`;
        return had;
      }
      const [made] = await sql`
        insert into public.erp_truck_master_options (category, code, name_en, sort_order) values ('truck_type', ${code}, ${name}, 100)
        on conflict (category, code) do update set is_active = true returning id, code, name_en, name_ur, name_ar, name_fa, name_ps`;
      return made;
    });
    if (!option) return NextResponse.json({ error: "The database could not be reached. Try again." }, { status: 503 });
    return NextResponse.json({ option });
  } catch (err: any) {
    rethrowIfNextControlFlow(err);
    return NextResponse.json({ error: err.message || "Failed to save the truck type" }, { status: err?.status ?? 500 });
  }
}
