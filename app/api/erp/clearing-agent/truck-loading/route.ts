import { NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { truckFormInScope } from "@/lib/api/truck-form-scope";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { allocateFormSerials } from "@/lib/services/form-serials";
import { handleApiError } from "@/lib/api/response";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";

/**
 * Clearing Agent — Truck Loading form (secure, scoped CRUD).
 * Table: truck_loadings (migration 20260731_clearing_agent_truck_forms.sql).
 * Attachments reuse /api/erp/documents (entity_type = 'truck_loading').
 */
const COLS =
  "id, country_id, country_branch_id, city_branch_id, loading_date, loading_serial, super_admin_serial, country_serial, branch_serial, entry_serial, truck_id, truck_name, truck_number, driver_name, driver_mobile_1, driver_mobile_2, cnic_passport, truck_owner_name, truck_owner_mobile, vehicle_type, goods_name, quantity, unit, net_weight, gross_weight, destination, dest_country_id, dest_state_province_id, dest_district_id, dest_city_id, booking_company_id, remarks, status, is_active, report_payload, created_at, updated_at";

/** The mobile Field User (loading / vehicle check) works on this form whatever the domain of the login; the profile caps everything else. */
const isFieldUser = (session: { mobileProfile?: string }) => session.mobileProfile === "mobile_field";

export async function GET(req: Request) {
  try {
    const session = await requireErpSession();
    const denied = isFieldUser(session) ? null : shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "read" });
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || "").trim();

    const supabase = createSupabaseAdminClient();
    let q = supabase.from("truck_loadings").select(`${COLS}, created_by`).is("deleted_at", null).order("loading_date", { ascending: false });
    if (!session.isSuperAdmin && session.countryIds && session.countryIds.length > 0) {
      q = q.or(`country_id.in.(${session.countryIds.join(",")}),country_id.is.null`);
    }
    if (search) {
      q = q.or(`truck_number.ilike.%${search}%,driver_name.ilike.%${search}%,goods_name.ilike.%${search}%,loading_serial.ilike.%${search}%`);
    }
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ records: ((data || []) as any[]).filter((row) => truckFormInScope(session, row)) });
  } catch (err: any) {
    return handleApiError(err);
  }
}

const FIELDS = [
  "dest_country_id", "dest_state_province_id", "dest_district_id", "dest_city_id",
  "truck_id", "loading_date", "loading_serial", "truck_name", "truck_number", "driver_name",
  "driver_mobile_1", "driver_mobile_2", "cnic_passport", "truck_owner_name",
  "truck_owner_mobile", "vehicle_type", "goods_name", "unit", "destination", "remarks",
  "booking_company_id",
];
const NUM = ["quantity", "net_weight", "gross_weight"];
// Everything the form collects that isn't a real column — booking/route/goods/
// carrier details the wizard shows but truck_loadings has no dedicated column
// for. Stored as-is in report_payload rather than silently discarded.
const NON_PAYLOAD_KEYS = new Set(["id", "country_id", "country_branch_id", "city_branch_id", ...FIELDS, ...NUM]);
function extractReportPayload(body: Record<string, unknown>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    if (!NON_PAYLOAD_KEYS.has(key)) payload[key] = body[key];
  }
  return payload;
}

export async function POST(req: Request) {
  try {
    const session = await requireErpSession();
    const denied = isFieldUser(session) ? null : shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "create" });
    const body = await req.json();

    if (!body.truck_number && !body.goods_name) {
      return NextResponse.json({ error: "truck_number or goods_name is required" }, { status: 400 });
    }

    const row: Record<string, unknown> = {
      country_id: body.country_id ?? (session.isSuperAdmin ? null : session.countryIds?.[0] ?? null),
      country_branch_id: body.country_branch_id ?? session.countryBranchIds?.[0] ?? null,
      city_branch_id: body.city_branch_id ?? session.cityBranchIds?.[0] ?? null,
      status: "active",
      is_active: true,
      created_by: session.userId,
    };
    for (const f of FIELDS) if (body[f] !== undefined) row[f] = body[f] === "" ? null : body[f];
    for (const n of NUM) if (body[n] !== undefined && body[n] !== "" && body[n] !== null) row[n] = Number(body[n]);
    row.report_payload = extractReportPayload(body);
    if (!row.loading_date) row.loading_date = new Date().toISOString().slice(0, 10);

    // Four independent serials for THIS form (never mixed with other modules).
    const serials = await allocateFormSerials("truck_loading", {
      countryId: row.country_id as string | null,
      branchKey: (row.country_branch_id as string | null) ?? (row.city_branch_id as string | null),
    });
    row.super_admin_serial = serials.superAdminSerial;
    row.country_serial = serials.countrySerial;
    row.branch_serial = serials.branchSerial;
    row.entry_serial = serials.entrySerial;
    if (!row.loading_serial) row.loading_serial = serials.entrySerial;

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("truck_loadings").insert(row).select(COLS).single();
    if (error) throw error;

    void saveVerifiedEnterpriseRecordTranslations({
      recordTable: "truck_loadings",
      recordId: (data as any).id,
      originalLanguage: session.preferredLanguage ?? "en",
      fields: [
        { fieldName: "goods_name", value: String(row.goods_name ?? ""), mode: "translate" },
        { fieldName: "driver_name", value: String(row.driver_name ?? ""), mode: "transliterate" },
        { fieldName: "truck_name", value: String(row.truck_name ?? ""), mode: "transliterate" },
        { fieldName: "truck_owner_name", value: String(row.truck_owner_name ?? ""), mode: "transliterate" }
      ],
      actorId: session.userId,
      source: "auto"
    });

    return NextResponse.json({ record: data });
  } catch (err: any) {
    return handleApiError(err);
  }
}
