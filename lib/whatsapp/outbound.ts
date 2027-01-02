import { randomUUID } from "crypto";
import { saveDocumentBlob } from "@/lib/documents/document-storage";
import { canSeeWhatsAppRow, limitToViewer, type WhatsAppRowScope, type WhatsAppViewer } from "@/lib/whatsapp/visibility";
import { accountForNewChat } from "@/lib/whatsapp/account-names";
import { canonicalWhatsAppPhone } from "@/lib/whatsapp/phone";
import { freeState, PAID_TEXT } from "@/lib/whatsapp/free-only";
import { matchCustomerByPhone } from "@/lib/whatsapp/customer-match";
import { safeFileName, type FileKind } from "@/lib/whatsapp/files";

const META_API = "https://graph.facebook.com/v19.0";

export type SendingAccount = {
  id: string;
  phone_number_id: string;
  access_token: string;
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
};

export class MetaSendError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
  }
}

async function meta(path: string, account: Pick<SendingAccount, "access_token">, init: RequestInit) {
  const res = await fetch(`${META_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${account.access_token}`, ...init.headers },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new MetaSendError(body?.error?.message ?? "Meta API error", body?.error?.code);
  return body;
}

export async function uploadMetaMedia(account: SendingAccount, bytes: Buffer, mime: string, filename: string): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", mime);
  form.set("file", new Blob([new Uint8Array(bytes)], { type: mime }), filename);
  const body = await meta(`/${account.phone_number_id}/media`, account, { method: "POST", body: form });
  if (!body?.id) throw new MetaSendError("Meta did not accept the file");
  return body.id;
}

/** Keeps a copy of a sent file so the ERP can show and download it. */
export async function storeSentFile(bytes: Buffer, mime: string, filename: string): Promise<string> {
  const saved = await saveDocumentBlob({ storageKey: `whatsapp/${randomUUID()}/${safeFileName(filename)}`, buffer: bytes, contentType: mime });
  return saved.storageKey;
}

/** The place a viewer's chats belong to when they write from the company's shared number. */
export async function homeScope(supabase: any, viewer: WhatsAppViewer): Promise<Required<WhatsAppRowScope> | null> {
  if (viewer.roles.includes("country_admin") && viewer.countryIds[0]) {
    return { country_id: viewer.countryIds[0], country_branch_id: null, city_branch_id: null };
  }
  if (viewer.roles.includes("main_branch_admin") && viewer.countryBranchIds[0]) {
    const { data } = await supabase.from("country_branches").select("id, country_id").eq("id", viewer.countryBranchIds[0]).maybeSingle();
    return data ? { country_id: data.country_id, country_branch_id: data.id, city_branch_id: null } : null;
  }
  if (!viewer.cityBranchIds[0]) return null;
  const { data } = await supabase.from("city_branches").select("id, country_id, country_branch_id").eq("id", viewer.cityBranchIds[0]).maybeSingle();
  return data ? { country_id: data.country_id, country_branch_id: data.country_branch_id, city_branch_id: data.id } : null;
}

/**
 * The company-wide account for the Super Admin, otherwise the viewer's own number. A branch or country without a
 * number of its own writes from the company's number; those chats belong to that branch, so it sees them and the answers.
 */
export async function pickAccount(supabase: any, viewer: WhatsAppViewer): Promise<SendingAccount | null> {
  const { data } = await limitToViewer(
    supabase
      .from("whatsapp_accounts")
      .select("id, phone_number_id, access_token, country_id, country_branch_id, city_branch_id, scope, is_default")
      .eq("is_active", true)
      .is("deleted_at", null),
    viewer
  );
  const own = (viewer.isSuperAdmin ? data?.find((a: any) => a.scope === "super_admin") : null) ?? data?.find((a: any) => a.is_default) ?? data?.[0] ?? null;
  if (own || viewer.isSuperAdmin) return own;

  const home = await homeScope(supabase, viewer);
  const company = home ? await companyAccount(supabase) : null;
  return company ? { ...company, ...home } : null;
}

async function companyAccount(supabase: any) {
  const { data } = await supabase
    .from("whatsapp_accounts")
    .select("id, phone_number_id, access_token, display_name, phone_number")
    .eq("scope", "super_admin")
    .eq("is_active", true)
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

/** What a branch without its own number may know about the shared one: that it is there, and what it is called. */
export async function sharedNumber(supabase: any, viewer: WhatsAppViewer) {
  const company = (await homeScope(supabase, viewer)) ? await companyAccount(supabase) : null;
  return company ? { id: company.id, display_name: company.display_name, phone_number: company.phone_number, is_active: true, shared: true } : null;
}

/** The person already has a chat on this number with the head office or another branch. */
export class ChatElsewhereError extends Error {
  readonly code = "CHAT_ELSEWHERE";
  constructor() {
    super("This person already has a chat with the head office or another branch.");
  }
}

/**
 * Finds or creates the contact and the chat for a phone number on this account. `name` is what the chat was started
 * from, such as "Chaman Branch Safe Account (ACC-000085)": the first account a person was written to from stays on the
 * chat. A new chat on the company's number belongs to the branch of the account that carries the phone number.
 */
export async function openChat(supabase: any, account: SendingAccount, phone: string, viewer: WhatsAppViewer, name?: string): Promise<{ conversationId: string; phone: string; scope: Required<WhatsAppRowScope> }> {
  const normalized = canonicalWhatsAppPhone(phone);
  if (!normalized) throw new Error("Invalid international WhatsApp number");

  let { data: contact, error: contactError } = await supabase
    .from("whatsapp_contacts")
    .select("id, phone_number, display_name, linked_account_id")
    .eq("whatsapp_account_id", account.id)
    .in("phone_number", [normalized, normalized.slice(1)])
    .is("deleted_at", null)
    .maybeSingle();
  if (contactError) throw new Error(contactError.message);
  const erp = await accountForNewChat(supabase, normalized, name);

  if (!contact) {
    const customer = await matchCustomerByPhone(supabase, normalized, account.country_id ?? null);
    const made = await supabase
      .from("whatsapp_contacts")
      .insert({
        whatsapp_account_id: account.id,
        phone_number: normalized,
        wa_profile_name: customer?.customer_name ?? name ?? normalized,
        display_name: customer?.customer_name ?? name ?? normalized,
        customer_id: customer?.id ?? null,
        linked_account_id: erp.named,
      })
      .select("id, phone_number")
      .single();
    if (made.error) throw new Error(made.error.message);
    contact = made.data;
  } else {
    const nameless = !contact.display_name || contact.display_name.replace(/\D/g, "") === normalized.slice(1);
    const news = { ...(erp.named && !contact.linked_account_id ? { linked_account_id: erp.named } : {}), ...(name && nameless ? { display_name: name } : {}) };
    if (Object.keys(news).length) await supabase.from("whatsapp_contacts").update(news).eq("id", contact.id);
  }

  let { data: conv } = await supabase
    .from("whatsapp_conversations")
    .select("id, country_id, country_branch_id, city_branch_id")
    .eq("whatsapp_account_id", account.id)
    .eq("contact_id", contact.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (conv && !canSeeWhatsAppRow(viewer, conv)) throw new ChatElsewhereError();
  if (!conv) {
    const shared = !account.country_id && !account.country_branch_id && !account.city_branch_id;
    const home = (shared && erp.scope) || { country_id: account.country_id, country_branch_id: account.country_branch_id, city_branch_id: account.city_branch_id };
    const made = await supabase
      .from("whatsapp_conversations")
      .insert({
        whatsapp_account_id: account.id,
        contact_id: contact.id,
        status: "open",
        unread_count: 0,
        ...home,
      })
      .select("id, country_id, country_branch_id, city_branch_id")
      .single();
    if (made.error) throw new Error(made.error.message);
    conv = made.data;
  }
  const { country_id = null, country_branch_id = null, city_branch_id = null } = conv;
  return { conversationId: conv.id, phone: contact.phone_number, scope: { country_id, country_branch_id, city_branch_id } };
}

export type Content =
  | { kind: "text"; text: string }
  | { kind: FileKind; mediaId: string; filename: string; mime: string; size: number; storageKey: string; caption?: string };

/** Sends one message, only if it is free, and records it, also when Meta refuses it, so the chat shows what happened. */
export async function deliver(
  supabase: any,
  input: { account: SendingAccount; conversationId: string; userId: string; to: string; content: Content }
): Promise<{ ok: true; messageId: string } | { ok: false; error: string; code?: number | string }> {
  const { account, content } = input;
  const { reason } = await freeState(supabase, { accountId: account.id, conversationId: input.conversationId });
  if (reason) return { ok: false, error: PAID_TEXT[reason], code: reason };
  const to = input.to.replace(/^\+/, "");
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to };
  const payload =
    content.kind === "text"
      ? { ...base, type: "text", text: { preview_url: false, body: content.text } }
      : content.kind === "image"
        ? { ...base, type: "image", image: { id: content.mediaId, caption: content.caption } }
        : { ...base, type: "document", document: { id: content.mediaId, filename: content.filename, caption: content.caption } };

  let wamid: string | null = null;
  let failure: { message: string; code?: number } | null = null;
  try {
    const body = await meta(`/${account.phone_number_id}/messages`, account, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    wamid = body?.messages?.[0]?.id ?? null;
  } catch (err) {
    failure = { message: err instanceof Error ? err.message : "Meta API error", code: err instanceof MetaSendError ? err.code : undefined };
  }

  const now = new Date().toISOString();
  const { data: row, error } = await supabase
    .from("whatsapp_messages")
    .insert({
      conversation_id: input.conversationId,
      whatsapp_account_id: account.id,
      country_id: account.country_id,
      country_branch_id: account.country_branch_id,
      city_branch_id: account.city_branch_id,
      sender_user_id: input.userId,
      direction: "outbound",
      message_type: content.kind,
      status: failure ? "failed" : "sent",
      body: content.kind === "text" ? content.text : content.caption ?? null,
      media_filename: content.kind === "text" ? null : content.filename,
      media_mime_type: content.kind === "text" ? null : content.mime,
      media_size_bytes: content.kind === "text" ? null : content.size,
      raw_payload: content.kind === "text" ? null : { storage_key: content.storageKey, meta_media_id: content.mediaId },
      external_message_id: wamid,
      failed_reason: failure?.message ?? null,
      failed_at: failure ? now : null,
      sent_at: failure ? null : now,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return failure ? { ok: false, error: failure.message, code: failure.code } : { ok: true, messageId: row.id };
}
