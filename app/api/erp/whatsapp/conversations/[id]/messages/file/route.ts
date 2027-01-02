import { NextRequest } from "next/server";
import { apiCreated, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkFile } from "@/lib/whatsapp/files";
import { freeState, PAID_TEXT } from "@/lib/whatsapp/free-only";
import { deliver, storeSentFile, uploadMetaMedia } from "@/lib/whatsapp/outbound";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";

// A picture or a document sent into one chat.
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "create" });
    const { id } = await params;

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError("FILE_EMPTY", "Choose a file", 422);
    const checked = checkFile(file.name, file.size);
    if (!checked.ok) return apiError(checked.code, "This file cannot be sent on WhatsApp", 422);
    const caption = String(form.get("caption") ?? "").trim().slice(0, 1024) || undefined;

    const supabase = createSupabaseAdminClient() as any;
    const { data: conv } = await supabase
      .from("whatsapp_conversations")
      .select("id, country_id, country_branch_id, city_branch_id, whatsapp_accounts:whatsapp_account_id(id, phone_number_id, access_token, country_id, country_branch_id, city_branch_id), whatsapp_contacts:contact_id(phone_number)")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!conv || !canSeeWhatsAppRow(session, conv)) return apiOk({ error: "Conversation not found" });
    authorizeApiScope(session, { resource: "whatsapp", action: "create", countryId: conv.country_id, countryBranchId: conv.country_branch_id, cityBranchId: conv.city_branch_id });

    const { reason } = await freeState(supabase, { accountId: conv.whatsapp_accounts.id, conversationId: id });
    if (reason) return apiError(reason, PAID_TEXT[reason], 409);

    const bytes = Buffer.from(await file.arrayBuffer());
    const [mediaId, storageKey] = await Promise.all([
      uploadMetaMedia(conv.whatsapp_accounts, bytes, checked.mime, file.name),
      storeSentFile(bytes, checked.mime, file.name),
    ]);
    const sent = await deliver(supabase, {
      account: { ...conv.whatsapp_accounts, country_id: conv.country_id, country_branch_id: conv.country_branch_id, city_branch_id: conv.city_branch_id },
      conversationId: id,
      userId: session.userId,
      to: conv.whatsapp_contacts.phone_number,
      content: { kind: checked.kind, mediaId, filename: file.name, mime: checked.mime, size: file.size, storageKey, caption },
    });
    if (!sent.ok) return apiError(typeof sent.code === "string" ? sent.code : "SEND_FAILED", sent.error, 502);
    return apiCreated({ messageId: sent.messageId });
  } catch (error) {
    return handleApiError(error);
  }
}
