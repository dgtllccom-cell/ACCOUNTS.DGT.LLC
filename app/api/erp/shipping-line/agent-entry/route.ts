import { isClearingMenu, clearingAgentForWrite, clearingRecordAllowed, clearingAgentCondition } from "@/lib/permissions/clearing-menu";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { withLocalPg } from "@/lib/db/local-postgres";
import { syncRecordTranslations } from "@/lib/i18n/record-translation-sync";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { rethrowIfNextControlFlow } from "@/lib/api/response";

// shipping_agent_entries has RLS enabled, gated to is_super_admin() (Person Master
// Phase 2 migration). SUPABASE_SERVICE_ROLE_KEY resolves to the anon key in this
// environment, so the Supabase admin client can get silently RLS-filtered to zero
// rows / blocked writes — same root cause already fixed for warehouses. Reads/writes
// go through a direct Postgres connection (withLocalPg) when available.
const geoId = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim()) ? v.trim() : null);

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "read" });
    const viaPg = await withLocalPg(async (sql) => {
      return sql`
        SELECT * FROM public.shipping_agent_entries
        WHERE deleted_at IS NULL AND ${clearingAgentCondition(sql, session, "clearing_agent_id")}
        ORDER BY created_at DESC
      `;
    });
    if (viaPg) return NextResponse.json({ success: true, data: viaPg });

    const supabase = createSupabaseAdminClient() as any;
    const { data, error } = await supabase
      .from("shipping_agent_entries")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ success: false, error: error.message, data: [] }, { status: error.status ?? 500 });

    return NextResponse.json({ success: true, data: (data || []).filter((row: any) => clearingRecordAllowed(session, row, "clearing_agent_id")) });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ success: false, error: error.message, data: [] }, { status: error.status ?? 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "create" });
    const body = await req.json();

    const {
      agent_code,
      agent_name,
      clearing_agent_id,
      shipping_line_name,
      shipping_line_id,
      contact_person,
      email,
      phone,
      city_name,
      country_name,
      address_country_id,
      state_province_id,
      city_id,
      status = "active",
      remarks,
    } = body;

    const payload = {
      agent_name: agent_name ? String(agent_name).trim() : "New Shipping Agent",
      clearing_agent_id: clearingAgentForWrite(session, clearing_agent_id),
      shipping_line_name: shipping_line_name ? String(shipping_line_name).trim() : null,
      shipping_line_id: shipping_line_id || null,
      contact_person: contact_person ? String(contact_person).trim() : null,
      email: email ? String(email).trim().toLowerCase() : null,
      phone: phone ? String(phone).trim() : null,
      city_name: city_name ? String(city_name).trim() : null,
      country_name: country_name ? String(country_name).trim() : null,
      // Location Management master ids (names above stay for reports)
      address_country_id: geoId(address_country_id),
      state_province_id: geoId(state_province_id),
      city_id: geoId(city_id),
      status: status || "active",
      remarks: remarks ? String(remarks).trim() : null,
    };

    const viaPg = await withLocalPg(async (sql) => {
      const [countRow] = await sql`SELECT COUNT(*)::int AS c FROM public.shipping_agent_entries`;
      const year = new Date().getFullYear();
      const serial = String((countRow?.c || 0) + 1).padStart(4, "0");
      const autoCode = agent_code || `SHIP-AGT-${year}-${serial}`;

      const rows = await sql`
        INSERT INTO public.shipping_agent_entries (
          agent_code, agent_name, clearing_agent_id, shipping_line_name, shipping_line_id,
          contact_person, email, phone, city_name, country_name,
          address_country_id, state_province_id, city_id, status, remarks
        ) VALUES (
          ${autoCode}, ${payload.agent_name}, ${payload.clearing_agent_id}::uuid,
          ${payload.shipping_line_name}, ${payload.shipping_line_id}::uuid,
          ${payload.contact_person}, ${payload.email}, ${payload.phone},
          ${payload.city_name}, ${payload.country_name},
          ${payload.address_country_id}::uuid, ${payload.state_province_id}::uuid, ${payload.city_id}::uuid,
          ${payload.status}, ${payload.remarks}
        )
        RETURNING *
      `;
      return rows[0];
    });

    if (viaPg) {
      void syncRecordTranslations({
        table: "shipping_agent_entries",
        recordId: viaPg.id,
        record: viaPg,
      }).catch(() => null);
      return NextResponse.json({ success: true, data: viaPg });
    }

    const year = new Date().getFullYear();
    const supabase = createSupabaseAdminClient() as any;
    const { count } = await supabase
      .from("shipping_agent_entries")
      .select("*", { count: "exact", head: true });
    const serial = String((count || 0) + 1).padStart(4, "0");
    const autoCode = agent_code || `SHIP-AGT-${year}-${serial}`;

    const { data, error } = await supabase
      .from("shipping_agent_entries")
      .insert({ ...payload, agent_code: autoCode, created_at: new Date().toISOString() })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status ?? 500 });
    }

    void syncRecordTranslations({
      table: "shipping_agent_entries",
      recordId: data.id,
      record: data,
    }).catch(() => null);

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ success: false, error: error.message }, { status: error.status ?? 500 });
  }
}

/**
 * Updates an EXISTING shipping agent by id. POST above always INSERTs with no
 * conflict handling at all, so the "Edit" flow in shipping-agent-entry-view.tsx
 * (which pre-fills the form including the row's id and even relabels the
 * heading to "Edit Shipping Agent Registration") was silently creating a
 * brand-new duplicate row on every save instead of updating the original.
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const body = await req.json();
    const id = body.id;
    if (!id) {
      return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    const TEXT_FIELDS = [
      "agent_name", "shipping_line_name", "contact_person", "email", "phone",
      "city_name", "country_name", "status", "remarks"
    ];
    for (const key of TEXT_FIELDS) {
      if (body[key] !== undefined) patch[key] = body[key] === "" ? null : String(body[key]).trim();
    }
    if (body.email !== undefined && body.email) patch.email = String(body.email).trim().toLowerCase();
    if (body.clearing_agent_id !== undefined) patch.clearing_agent_id = clearingAgentForWrite(session, body.clearing_agent_id);
    if (body.shipping_line_id !== undefined) patch.shipping_line_id = body.shipping_line_id || null;
    for (const key of ["address_country_id", "state_province_id", "city_id"]) if (body[key] !== undefined) patch[key] = geoId(body[key]);

    const viaPg = await withLocalPg(async (sql) => {
      const rows = await sql`
        UPDATE public.shipping_agent_entries SET ${sql(patch as any)}
        WHERE id = ${id}::uuid AND deleted_at IS NULL AND ${clearingAgentCondition(sql, session, "clearing_agent_id")}
        RETURNING *
      `;
      return rows[0] ?? null;
    });

    let data = viaPg;
    if (!data) {
      const supabase = createSupabaseAdminClient() as any;
      let query = supabase
        .from("shipping_agent_entries")
        .update(patch)
        .eq("id", id)
        .is("deleted_at", null);
      if (isClearingMenu(session)) query = query.in("clearing_agent_id", session.clearingAgentIds);
      const res = await query.select("*").maybeSingle();
      if (res.error) {
        return NextResponse.json({ success: false, error: res.error.message }, { status: res.error.status ?? 500 });
      }
      data = res.data;
    }

    if (!data) {
      return NextResponse.json({ success: false, error: "Shipping agent not found." }, { status: 404 });
    }

    void syncRecordTranslations({
      table: "shipping_agent_entries",
      recordId: data.id,
      record: data,
    }).catch(() => null);

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ success: false, error: error.message }, { status: error.status ?? 500 });
  }
}
