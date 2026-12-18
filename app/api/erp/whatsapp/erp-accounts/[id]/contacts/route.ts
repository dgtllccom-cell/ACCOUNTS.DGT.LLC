import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";
import { canEditAccountContacts, checkContacts } from "@/lib/whatsapp/account-contacts";

export const dynamic = "force-dynamic";

const refuse = (status: number, error: string) => Response.json({ ok: false, error: { code: status === 403 ? "FORBIDDEN" : "BAD_REQUEST", message: error } }, { status });

/** Replace the numbers and emails saved on one account. Admins only, and only inside their own country or branch. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });
    if (!canEditAccountContacts(session)) return refuse(403, "Only an admin can change numbers.");

    const { id } = await params;
    const body = await request.json().catch(() => null);
    const checked = checkContacts(body?.contacts);
    if (!checked.ok) return refuse(400, checked.error);

    const supabase = createSupabaseAdminClient() as any;
    const { data: account, error } = await supabase
      .from("enterprise_accounts")
      .select("id, name, contacts, country_id, country_branch_id, city_branch_id")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!account || !canSeeWhatsAppRow(session, account)) return refuse(403, "This account is outside your country or branch.");

    const { error: updateError } = await supabase.from("enterprise_accounts").update({ contacts: checked.contacts }).eq("id", id);
    if (updateError) throw new Error(updateError.message);

    try {
      await supabase.from("audit_logs").insert({
        company_id: null,
        actor_id: session.userId,
        action: "account.contacts_updated",
        entity_table: "enterprise_accounts",
        entity_id: id,
        before: { contacts: account.contacts },
        after: { contacts: checked.contacts },
      });
    } catch {
      // the change is saved; a failed log line must not undo it
    }
    return apiOk({ contacts: checked.contacts });
  } catch (error) {
    return handleApiError(error);
  }
}
