import { NextRequest } from "next/server";
import { z } from "zod";
import { apiCreated, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { fetchMetaNumbers, loadMetaConnection } from "@/lib/whatsapp/meta-connection";
import { loadWebhookSecrets } from "@/lib/whatsapp/webhook-config";

// The company's Meta connection is the Super Admin's alone. The token is written here and never sent back.
export const dynamic = "force-dynamic";

const superAdminOnly = () => apiError("FORBIDDEN", "Only the Super Admin can manage the Meta connection", 403);
const refused = () => apiError("META_REJECTED", "Meta did not accept the business account ID and token", 422);

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return superAdminOnly();
    const supabase = createSupabaseAdminClient() as any;
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const [connection, accounts, branchRows] = await Promise.all([
      loadMetaConnection(supabase),
      supabase.from("whatsapp_accounts").select("id, scope, display_name, phone_number, phone_number_id, country_id, city_branch_id").is("deleted_at", null),
      supabase.from("city_branches").select("id, name, city_name, country_id, countries:country_id(name)").is("deleted_at", null).order("name"),
    ]);
    if (accounts.error) throw new Error(accounts.error.message);
    if (branchRows.error) throw new Error(branchRows.error.message);

    const flat = (branchRows.data ?? []).map((b: any) => ({
      id: b.id,
      city_branch_id: b.id,
      name: b.name || b.city_name,
      country_id: b.country_id,
      countryName: b.countries?.name ?? "",
    }));
    const branches = await localizeJoinedNames<any>(flat, lang, [
      { idField: "city_branch_id", nameField: "name", table: "city_branches", field: "name" },
      { idField: "country_id", nameField: "countryName", table: "countries", field: "name" },
    ]).catch(() => flat);

    const numbers = connection ? await fetchMetaNumbers(connection.waba_id, connection.access_token) : null;

    return apiOk({
      wabaId: connection?.waba_id ?? null,
      tokenWorks: numbers !== null,
      numbers: numbers ?? [],
      accounts: accounts.data ?? [],
      branches,
      repliesOn: !!(await loadWebhookSecrets(supabase)).appSecret,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const tokenSchema = z.object({
  accessToken: z.string().trim().min(20),
  wabaId: z.string().trim().regex(/^\d{5,30}$/).optional(),
  phoneNumberId: z.string().trim().optional(),
});

/** Saves the token once. With no connection yet, it also connects the Super Admin's number. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return superAdminOnly();
    const body = tokenSchema.parse(await request.json());
    const supabase = createSupabaseAdminClient() as any;

    const connection = await loadMetaConnection(supabase);
    const wabaId = connection?.waba_id ?? body.wabaId;
    if (!wabaId) return refused();
    const numbers = await fetchMetaNumbers(wabaId, body.accessToken);
    if (!numbers?.length) return refused();

    if (connection) {
      const { error } = await supabase
        .from("whatsapp_accounts")
        .update({ access_token: body.accessToken, updated_at: new Date().toISOString() })
        .eq("waba_id", wabaId)
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
      return apiOk({ saved: true });
    }

    const number = numbers.find((n) => n.id === body.phoneNumberId) ?? numbers[0];
    const { error } = await supabase.from("whatsapp_accounts").insert({
      scope: "super_admin",
      display_name: number.verifiedName || number.phone,
      phone_number: number.phone,
      phone_number_id: number.id,
      waba_id: wabaId,
      access_token: body.accessToken,
      created_by: session.userId,
    });
    if (error) throw new Error(error.message);
    return apiOk({ saved: true });
  } catch (error) {
    return handleApiError(error);
  }
}

const assignSchema = z.object({
  phoneNumberId: z.string().trim().min(5),
  scope: z.enum(["super_admin", "country", "city_branch"]),
  countryId: z.string().uuid().optional(),
  cityBranchId: z.string().uuid().optional(),
  displayName: z.string().trim().min(2).max(100),
});

/** Gives one of Meta's numbers to the company, a country or a branch. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return superAdminOnly();
    const body = assignSchema.parse(await request.json());
    const supabase = createSupabaseAdminClient() as any;

    const connection = await loadMetaConnection(supabase);
    if (!connection) return refused();
    const number = (await fetchMetaNumbers(connection.waba_id, connection.access_token))?.find((n) => n.id === body.phoneNumberId);
    if (!number) return refused();

    let countryId: string | null = null;
    let countryBranchId: string | null = null;
    let cityBranchId: string | null = null;
    if (body.scope === "country") {
      countryId = body.countryId ?? null;
      if (!countryId) return apiError("CHOOSE_PLACE", "Choose the country", 422);
    }
    if (body.scope === "city_branch") {
      const { data: branch } = await supabase
        .from("city_branches")
        .select("id, country_id, country_branch_id")
        .eq("id", body.cityBranchId ?? "00000000-0000-0000-0000-000000000000")
        .maybeSingle();
      if (!branch) return apiError("CHOOSE_PLACE", "Choose the branch", 422);
      countryId = branch.country_id;
      countryBranchId = branch.country_branch_id;
      cityBranchId = branch.id;
    }

    const { data, error } = await supabase
      .from("whatsapp_accounts")
      .insert({
        scope: body.scope,
        country_id: countryId,
        country_branch_id: countryBranchId,
        city_branch_id: cityBranchId,
        display_name: body.displayName,
        phone_number: number.phone,
        phone_number_id: number.id,
        waba_id: connection.waba_id,
        access_token: connection.access_token,
        created_by: session.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return apiCreated({ accountId: data.id });
  } catch (error) {
    return handleApiError(error);
  }
}
