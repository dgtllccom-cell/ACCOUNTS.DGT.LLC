import { t } from "@/lib/i18n/ui";
import { getRequestLanguage } from "@/lib/i18n/server";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { writeAuditLog } from "@/lib/api/supabase";
import { typedMatches } from "@/lib/channels/typed-confirmation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const accountUpdateSchema = z.object({
  displayName: z.string().min(2).max(100).optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  accessToken: z.string().min(1).optional()
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const session = await requireErpSession();
    const { id } = await params;
    const body = accountUpdateSchema.parse(await request.json());

    const supabase = createSupabaseAdminClient();

    // Load account to check scope ownership
    const { data: account, error: fetchError } = await (supabase as any)
      .from("whatsapp_accounts")
      .select("id, country_id, country_branch_id, city_branch_id")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();

    if (fetchError || !account) return apiOk({ error: "Not found" });
    if (!account.country_id && !session.isSuperAdmin) return apiError("FORBIDDEN", "Only the Super Admin can change the company-wide number", 403);

    authorizeApiScope(session, {
      resource: "whatsapp",
      action: "delete",
      countryId: account.country_id,
      countryBranchId: account.country_branch_id,
      cityBranchId: account.city_branch_id
    });

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.displayName !== undefined) updates.display_name = body.displayName;
    if (body.isActive !== undefined) updates.is_active = body.isActive;
    if (body.isDefault !== undefined) updates.is_default = body.isDefault;
    if (body.accessToken !== undefined) updates.access_token = body.accessToken;

    const { error } = await (supabase as any)
      .from("whatsapp_accounts")
      .update(updates)
      .eq("id", id);

    if (error) throw new Error(error.message);

    return apiOk({ accountId: id });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Hides the number (its token stays, so it can be brought back). Super Admin only, and only with the number typed out. */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only the Super Admin can remove a WhatsApp number", 403);
    const { id } = await params;
    const supabase = createSupabaseAdminClient() as any;

    const { data: account } = await supabase.from("whatsapp_accounts").select("id, phone_number, display_name").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!account) return apiError("NOT_FOUND", "This number is not connected", 404);
    if (!typedMatches(account.phone_number, request.nextUrl.searchParams.get("confirm"))) {
      return apiError("CONFIRMATION_NEEDED", t(await getRequestLanguage(), "guard.type_to_confirm", "To remove it, type this exactly:"), 422);
    }

    const { error } = await supabase.from("whatsapp_accounts").update({ deleted_at: new Date().toISOString(), is_active: false }).eq("id", id);
    if (error) throw new Error(error.message);
    await writeAuditLog({ action: "whatsapp_number_removed", entityTable: "whatsapp_accounts", entityId: id, before: { phone_number: account.phone_number, display_name: account.display_name } });
    return apiOk({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Brings a removed number back. */
export async function POST(_request: NextRequest, { params }: Params) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only the Super Admin can bring a number back", 403);
    const { id } = await params;
    const supabase = createSupabaseAdminClient() as any;

    const { data: account } = await supabase.from("whatsapp_accounts").select("id, phone_number, phone_number_id").eq("id", id).not("deleted_at", "is", null).maybeSingle();
    if (!account) return apiError("NOT_FOUND", "This number is not in the removed list", 404);
    const { data: twin } = await supabase.from("whatsapp_accounts").select("id").eq("phone_number_id", account.phone_number_id).is("deleted_at", null).maybeSingle();
    if (twin) return apiError("ALREADY_CONNECTED", "This number is already connected", 409);

    const { error } = await supabase.from("whatsapp_accounts").update({ deleted_at: null, is_active: true, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    await writeAuditLog({ action: "whatsapp_number_brought_back", entityTable: "whatsapp_accounts", entityId: id, after: { phone_number: account.phone_number } });
    return apiOk({ restored: true });
  } catch (error) {
    return handleApiError(error);
  }
}
