import { NextRequest } from "next/server";
import { z } from "zod";
import { apiCreated, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { sharedNumber } from "@/lib/whatsapp/outbound";
import { limitToViewer } from "@/lib/whatsapp/visibility";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { samePhone, scopeRefusal } from "@/lib/whatsapp/account-scope";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

// This route uses cookies() via requireErpSession — must be dynamic
export const dynamic = "force-dynamic";

/**
 * Accept UUID, empty string, null, or undefined for optional scope IDs.
 * Super-admin accounts legitimately send no scope IDs at all.
 */
const nullableOptionalUuid = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : null));

const accountCreateSchema = z.object({
  scope: z.enum(["super_admin", "country", "country_branch", "city_branch"]),
  countryId: nullableOptionalUuid,
  countryBranchId: nullableOptionalUuid,
  cityBranchId: nullableOptionalUuid,
  displayName: z.string().min(2).max(100),
  phoneNumber: z.string().min(7).max(20),
  phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "Phone Number ID must be the digits shown by Meta"),
  wabaId: z.string().trim().regex(/^\d{5,30}$/, "WhatsApp Business Account ID must be the digits shown by Meta"),
  accessToken: z.string().trim().min(20, "Access Token is required"),
  verifyToken: z.string().optional()
});


export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });

    const supabase = createSupabaseAdminClient();
    if (request.nextUrl.searchParams.get("removed") === "1") {
      if (!session.isSuperAdmin) return apiOk([]);
      const removed = await (supabase as any).from("whatsapp_accounts").select("id, display_name, phone_number, phone_number_id").not("deleted_at", "is", null).order("deleted_at", { ascending: false });
      if (removed.error) throw new Error(removed.error.message);
      const live = await (supabase as any).from("whatsapp_accounts").select("phone_number_id").is("deleted_at", null);
      const connected = new Set<string>((live.data ?? []).map((r: any) => r.phone_number_id));
      // one line per number, and none for a number that is connected again
      const once = (removed.data ?? []).filter((r: any) => !connected.has(r.phone_number_id) && connected.add(r.phone_number_id));
      return apiOk(once);
    }
    let query = (supabase as any)
      .from("whatsapp_accounts")
      .select(`
        id, scope, display_name, phone_number, phone_number_id, waba_id,
        is_active, is_default, webhook_registered,
        country_id, country_branch_id, city_branch_id,
        created_at, updated_at,
        countries:country_id(id, name),
        country_branches:country_branch_id(id, name),
        city_branches:city_branch_id(id, name, city_name)
      `)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    query = limitToViewer(query, session);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    let localizedData: any[] = data ?? [];
    try {
      const flat = localizedData.map((r: any) => ({
        country_id: r.country_id, countryNameFlat: r.countries?.name,
        country_branch_id: r.country_branch_id, countryBranchNameFlat: r.country_branches?.name,
        city_branch_id: r.city_branch_id, cityBranchNameFlat: r.city_branches?.name
      }));
      const localizedFlat = await localizeJoinedNames<any>(flat, lang, [
        { idField: "country_id", nameField: "countryNameFlat", table: "countries", field: "name" },
        { idField: "country_branch_id", nameField: "countryBranchNameFlat", table: "country_branches", field: "name" },
        { idField: "city_branch_id", nameField: "cityBranchNameFlat", table: "city_branches", field: "name" }
      ]);
      localizedData = localizedData.map((r: any, i: number) => ({
        ...r,
        countries: r.countries ? { ...r.countries, name: localizedFlat[i].countryNameFlat } : r.countries,
        country_branches: r.country_branches ? { ...r.country_branches, name: localizedFlat[i].countryBranchNameFlat } : r.country_branches,
        city_branches: r.city_branches ? { ...r.city_branches, name: localizedFlat[i].cityBranchNameFlat } : r.city_branches
      }));
    } catch {
      // keep original names
    }

    if (!localizedData.length && !session.isSuperAdmin) {
      const shared = await sharedNumber(supabase, session);
      if (shared) localizedData = [shared];
    }
    return apiOk(localizedData);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = accountCreateSchema.parse(await request.json());
    const supabase = createSupabaseAdminClient();

    let countryId = body.countryId ?? null;
    let countryBranchId = body.countryBranchId ?? null;
    let cityBranchId = body.cityBranchId ?? null;

    // Resolve scope IDs if they are not provided
    if (body.scope === "city_branch") {
      if (!cityBranchId && session.cityBranchIds.length > 0) {
        cityBranchId = session.cityBranchIds[0];
      }
      if (cityBranchId) {
        const { data: cb } = await (supabase as any)
          .from("city_branches")
          .select("country_id, country_branch_id")
          .eq("id", cityBranchId)
          .maybeSingle();
        if (cb) {
          countryId = cb.country_id;
          countryBranchId = cb.country_branch_id;
        }
      }
    } else if (body.scope === "country_branch") {
      if (!countryBranchId && session.countryBranchIds.length > 0) {
        countryBranchId = session.countryBranchIds[0];
      }
      if (countryBranchId) {
        const { data: cb } = await (supabase as any)
          .from("country_branches")
          .select("country_id")
          .eq("id", countryBranchId)
          .maybeSingle();
        if (cb) {
          countryId = cb.country_id;
        }
      }
    } else if (body.scope === "country") {
      if (!countryId && session.countryIds.length > 0) {
        countryId = session.countryIds[0];
      }
    }

    // Enforce scope integrity constraints
    if (body.scope === "super_admin") {
      countryId = null;
      countryBranchId = null;
      cityBranchId = null;
    } else if (body.scope === "country") {
      countryBranchId = null;
      cityBranchId = null;
    } else if (body.scope === "country_branch") {
      cityBranchId = null;
    }

    const refused = scopeRefusal(session, body.scope, { countryId, countryBranchId, cityBranchId });
    if (refused) return apiError("FORBIDDEN", refused, 403);

    authorizeApiScope(session, {
      resource: "whatsapp",
      action: "delete",
      countryId,
      countryBranchId,
      cityBranchId
    });

    // Nothing is saved unless Meta accepts these credentials and reports the same phone number.
    const meta = await fetch(`https://graph.facebook.com/v19.0/${body.phoneNumberId}?fields=display_phone_number`, {
      headers: { Authorization: `Bearer ${body.accessToken}` },
      signal: AbortSignal.timeout(15_000),
    })
      .then((res) => res.json())
      .catch(() => null);
    if (!meta?.display_phone_number) {
      return apiError("META_REJECTED", `Meta did not accept these details: ${meta?.error?.message || "no answer from Meta"}`, 422);
    }
    if (!samePhone(body.phoneNumber, meta.display_phone_number)) {
      return apiError("PHONE_MISMATCH", `This Phone Number ID belongs to ${meta.display_phone_number}, not to the number you typed`, 422);
    }

    const { data, error } = await (supabase as any)
      .from("whatsapp_accounts")
      .insert({
        scope: body.scope,
        country_id: countryId,
        country_branch_id: countryBranchId,
        city_branch_id: cityBranchId,
        display_name: body.displayName,
        phone_number: body.phoneNumber,
        phone_number_id: body.phoneNumberId,
        waba_id: body.wabaId,
        access_token: body.accessToken,
        verify_token: body.verifyToken ?? null,
        created_by: session.userId
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    return apiCreated({ accountId: data.id });
  } catch (error) {
    return handleApiError(error);
  }
}
