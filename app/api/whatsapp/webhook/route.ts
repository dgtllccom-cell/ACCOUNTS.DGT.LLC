/**
 * /api/whatsapp/webhook
 *
 * Handles Meta WhatsApp Cloud API webhook:
 *   GET  — webhook verification (hub.challenge handshake)
 *   POST — incoming events (messages, status updates, media)
 *
 * Uses Supabase Admin client to bypass RLS — the webhook has no user session.
 * All data is scoped by matching the phone_number_id to the whatsapp_accounts table.
 */

import { after, NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { accountForNewChat } from "@/lib/whatsapp/account-names";
import { matchCustomerByPhone } from "@/lib/whatsapp/customer-match";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadWebhookSecrets } from "@/lib/whatsapp/webhook-config";
import { fetchMetaMedia, keepCopy, plainMime } from "@/lib/whatsapp/media";

// ─── GET: Webhook verification ───────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const { verifyToken } = await loadWebhookSecrets(createSupabaseAdminClient());

  if (mode === "subscribe" && verifyToken && token === verifyToken && challenge) {
    console.log("[WhatsApp Webhook] Verified successfully");
    return new NextResponse(challenge, { status: 200 });
  }

  console.warn("[WhatsApp Webhook] Verification failed", { mode });
  return new NextResponse("Forbidden", { status: 403 });
}

// ─── POST: Incoming webhook events ───────────────────────────────────────────

export async function POST(request: NextRequest) {
  // 1. Verify HMAC signature
  const rawBody = await request.text();
  const { appSecret } = await loadWebhookSecrets(createSupabaseAdminClient());
  if (!verifySignature(rawBody, request.headers.get("x-hub-signature-256") ?? "", appSecret)) {
    console.warn("[WhatsApp Webhook] Invalid signature");
    return new NextResponse("Unauthorized", { status: 401 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Bad Request", { status: 400 });
  }

  // 2. Store before answering: if saving fails Meta is told, and it delivers the message again.
  try {
    await processWebhookPayload(payload);
  } catch (err) {
    console.error("[WhatsApp Webhook] Processing error:", err);
    return new NextResponse("Error", { status: 500 });
  }

  return new NextResponse("OK", { status: 200 });
}

// ─── Signature verification ───────────────────────────────────────────────────

function verifySignature(body: string, signature: string, appSecret: string): boolean {
  if (!appSecret) return false; // Fail closed — an unconfigured secret must not accept unsigned webhooks
  if (!signature.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(body).digest("hex");
  const wanted = Buffer.from(`sha256=${expected}`);
  const given = Buffer.from(signature);
  return wanted.length === given.length && crypto.timingSafeEqual(wanted, given);
}

// ─── Main payload processor ───────────────────────────────────────────────────

async function processWebhookPayload(payload: MetaWebhookPayload) {
  if (payload.object !== "whatsapp_business_account") return;

  const supabase = createSupabaseAdminClient();

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages") continue;
      const value = change.value;

      // Resolve the WhatsApp account from phone_number_id
      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      const { data: account } = await supabase
        .from("whatsapp_accounts")
        .select("id, country_id, country_branch_id, city_branch_id, is_active, access_token")
        .eq("phone_number_id", phoneNumberId)
        .is("deleted_at", null)
        .maybeSingle();

      if (!account || !account.is_active) {
        console.warn("[WhatsApp Webhook] Unknown or inactive phone_number_id:", phoneNumberId);
        continue;
      }

      const scopeCols = {
        country_id: account.country_id,
        country_branch_id: account.country_branch_id,
        city_branch_id: account.city_branch_id,
        whatsapp_account_id: account.id
      };

      // Process messages
      for (const msg of value.messages ?? []) {
        await processInboundMessage(supabase, scopeCols, msg, value.contacts?.[0], account.access_token);
      }

      // Process status updates
      for (const status of value.statuses ?? []) {
        await processStatusUpdate(supabase, status);
      }
    }
  }
}

// ─── Inbound message processor ────────────────────────────────────────────────

async function processInboundMessage(
  supabase: any,
  scope: ScopeColumns,
  msg: MetaMessage,
  contactInfo?: MetaContact,
  accessToken?: string | null
) {
  const phoneNumber = normalizePhone(msg.from);

  // 1. Find or create the contact. The unique indexes skip deleted rows, so an upsert cannot name them.
  const contact = await findOrCreate(
    supabase,
    "whatsapp_contacts",
    { whatsapp_account_id: scope.whatsapp_account_id, phone_number: phoneNumber },
    {
      country_id: scope.country_id,
      country_branch_id: scope.country_branch_id,
      city_branch_id: scope.city_branch_id,
      wa_profile_name: contactInfo?.profile?.name ?? null
    },
    "id, customer_id"
  );
  await supabase.from("whatsapp_contacts").update({ last_seen_at: new Date().toISOString() }).eq("id", contact.id);

  // Try to link to ERP customer by phone if not already linked
  if (!contact.customer_id) {
    await tryLinkErpCustomer(supabase, contact.id, phoneNumber, scope.country_id);
  }

  // 2. Find or create the conversation; a new message opens a resolved one again
  const shared = !scope.country_id && !scope.country_branch_id && !scope.city_branch_id;
  const home = (shared && (await accountForNewChat(supabase, phoneNumber)).scope) || { country_id: scope.country_id, country_branch_id: scope.country_branch_id, city_branch_id: scope.city_branch_id };
  const conversation = await findOrCreate(
    supabase,
    "whatsapp_conversations",
    { whatsapp_account_id: scope.whatsapp_account_id, contact_id: contact.id },
    home,
    "id, country_id, country_branch_id, city_branch_id"
  );
  await supabase.from("whatsapp_conversations").update({ status: "open" }).eq("id", conversation.id);

  // 3. Deduplicate by wamid
  const { count } = await supabase
    .from("whatsapp_messages")
    .select("id", { count: "exact", head: true })
    .eq("external_message_id", msg.id);

  if ((count ?? 0) > 0) return; // Already processed

  // 4. Build message record
  // A chat a branch started on the company's number belongs to that branch, and so does the answer.
  const owner = { country_id: conversation.country_id, country_branch_id: conversation.country_branch_id, city_branch_id: conversation.city_branch_id };
  const messageRecord = buildMessageRecord({ ...scope, ...owner }, conversation.id, msg);

  const { data: saved, error } = await supabase.from("whatsapp_messages").insert(messageRecord).select("id").maybeSingle();
  if (error && error.code !== "23505") throw new Error(error.message);

  // A picture, voice message or document: our own copy, fetched once Meta has its answer.
  const mediaId = (msg.image ?? msg.document ?? msg.audio ?? msg.video ?? msg.sticker)?.id;
  if (saved && mediaId && accessToken) {
    after(async () => {
      const file = await fetchMetaMedia(mediaId, accessToken);
      if (file) await keepCopy(supabase, { id: saved.id, raw_payload: msg, media_filename: messageRecord.media_filename }, { bytes: file.bytes, mime: plainMime(file.mime ?? messageRecord.media_mime_type ?? "application/octet-stream") });
    });
  }
}

async function findOrCreate(supabase: any, table: string, key: Record<string, string>, rest: Record<string, unknown>, columns: string) {
  const find = () => supabase.from(table).select(columns).match(key).is("deleted_at", null).maybeSingle();
  const found = await find();
  if (found.data) return found.data;
  const made = await supabase.from(table).insert({ ...key, ...rest }).select(columns).single();
  if (made.data) return made.data;
  const again = await find(); // another delivery created it first
  if (again.data) return again.data;
  throw new Error(made.error?.message ?? `Could not save to ${table}`);
}

function buildMessageRecord(scope: ScopeColumns, conversationId: string, msg: MetaMessage) {
  const msgType = detectMessageType(msg);
  let body: string | null = null;
  const mediaUrl: string | null = null;
  let mediaMime: string | null = null;

  if (msg.text) body = msg.text.body;
  if (msg.image) { body = msg.image.caption ?? null; mediaMime = "image/jpeg"; }
  if (msg.document) { body = msg.document.caption ?? msg.document.filename ?? null; mediaMime = msg.document.mime_type ?? null; }
  if (msg.audio) { mediaMime = msg.audio.mime_type ?? "audio/ogg"; }
  if (msg.video) { body = msg.video.caption ?? null; mediaMime = msg.video.mime_type ?? "video/mp4"; }
  if (msg.sticker) { mediaMime = "image/webp"; }

  return {
    conversation_id: conversationId,
    whatsapp_account_id: scope.whatsapp_account_id,
    country_id: scope.country_id,
    country_branch_id: scope.country_branch_id,
    city_branch_id: scope.city_branch_id,
    direction: "inbound",
    message_type: msgType,
    status: "delivered",
    body,
    media_mime_type: mediaMime,
    media_filename: msg.document?.filename ?? null,
    media_url: mediaUrl,
    external_message_id: msg.id,
    context_message_id: msg.context?.id ?? null,
    sender_phone: normalizePhone(msg.from),
    raw_payload: msg,
    sent_at: msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : new Date().toISOString()
  };
}

// ─── Status update processor ──────────────────────────────────────────────────

async function processStatusUpdate(supabase: any, status: MetaStatus) {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (status.status === "delivered") {
    update.status = "delivered";
    update.delivered_at = new Date(Number(status.timestamp) * 1000).toISOString();
  } else if (status.status === "read") {
    update.status = "read";
    update.read_at = new Date(Number(status.timestamp) * 1000).toISOString();
  } else if (status.status === "failed") {
    update.status = "failed";
    update.failed_at = new Date(Number(status.timestamp) * 1000).toISOString();
    update.failed_reason = status.errors?.[0]?.message ?? "Unknown error";
  }

  await supabase
    .from("whatsapp_messages")
    .update(update)
    .eq("external_message_id", status.id);
}

// ─── ERP customer linking ─────────────────────────────────────────────────────

async function tryLinkErpCustomer(
  supabase: any,
  contactId: string,
  phoneNumber: string,
  countryId: string | null
) {
  const customer = await matchCustomerByPhone(supabase, phoneNumber, countryId);

  if (customer) {
    await supabase
      .from("whatsapp_contacts")
      .update({ customer_id: customer.id, display_name: customer.customer_name })
      .eq("id", contactId);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("+") ? digits : `+${digits}`;
}

function detectMessageType(msg: MetaMessage): string {
  if (msg.text) return "text";
  if (msg.image) return "image";
  if (msg.document) return "document";
  if (msg.audio) return "audio";
  if (msg.video) return "video";
  if (msg.sticker) return "sticker";
  if (msg.location) return "location";
  if (msg.contacts) return "contact";
  if (msg.reaction) return "reaction";
  return "unknown";
}

// ─── Meta API Types ───────────────────────────────────────────────────────────

type ScopeColumns = {
  whatsapp_account_id: string;
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
};

type MetaWebhookPayload = {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      field: string;
      value: MetaChangeValue;
    }>;
  }>;
};

type MetaChangeValue = {
  metadata?: { phone_number_id: string; display_phone_number: string };
  contacts?: MetaContact[];
  messages?: MetaMessage[];
  statuses?: MetaStatus[];
};

type MetaContact = {
  profile?: { name: string };
  wa_id: string;
};

type MetaMessage = {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  context?: { id: string; from: string };
  text?: { body: string };
  image?: { id: string; mime_type?: string; caption?: string };
  document?: { id: string; mime_type?: string; filename?: string; caption?: string };
  audio?: { id: string; mime_type?: string };
  video?: { id: string; mime_type?: string; caption?: string };
  sticker?: { id: string; mime_type?: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  contacts?: unknown[];
  reaction?: { message_id: string; emoji: string };
};

type MetaStatus = {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: string;
  recipient_id: string;
  errors?: Array<{ code: number; message: string }>;
};
