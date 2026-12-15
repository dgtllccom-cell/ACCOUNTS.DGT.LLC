import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Mail activity log: one row in `erp_email_messages` for every mail that leaves
 * (outgoing) or is seen arriving (incoming) in any DGT mailbox, so the Super Admin
 * can see who sent / received what and when. Logging never blocks mail delivery.
 */
export interface MailActivityEntry {
  direction: "outgoing" | "incoming";
  account: {
    id: string;
    emailAddress: string;
    displayName: string;
    countryId?: string | null;
    countryBranchId?: string | null;
    cityBranchId?: string | null;
  };
  senderUserId?: string | null;
  senderName: string;
  senderEmail: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  externalMessageId?: string | null;
  occurredAt?: string | null;
  actorUserId?: string | null;
  actorName?: string | null;
}

const BODY_LIMIT = 4000;

function toRow(e: MailActivityEntry, withUserId: boolean) {
  const when = e.occurredAt || new Date().toISOString();
  return {
    channel: "email",
    folder: e.direction === "outgoing" ? "sent" : "inbox",
    email_account_id: e.account.id,
    country_id: e.account.countryId ?? null,
    country_branch_id: e.account.countryBranchId ?? null,
    city_branch_id: e.account.cityBranchId ?? null,
    sender_user_id: withUserId ? e.senderUserId ?? null : null,
    sender_name: e.senderName || e.senderEmail || "Unknown",
    sender_email: e.senderEmail,
    recipient_to: e.to,
    recipient_cc: e.cc ?? "",
    recipient_bcc: e.bcc ?? "",
    subject: e.subject || "(no subject)",
    body: (e.body || "").slice(0, BODY_LIMIT),
    delivery_status: e.direction === "outgoing" ? "sent" : "received",
    external_message_id: e.externalMessageId ?? null,
    direction: e.direction,
    linked_module: "mail_activity",
    audit_payload: {
      mailbox: e.account.emailAddress,
      mailboxName: e.account.displayName,
      actorUserId: e.actorUserId ?? e.senderUserId ?? null,
      actorName: e.actorName ?? null
    },
    sent_at: e.direction === "outgoing" ? when : null,
    received_at: e.direction === "incoming" ? when : null
  };
}

export async function logMailActivity(entry: MailActivityEntry): Promise<void> {
  try {
    const admin = createSupabaseAdminClient() as any;
    let res = await admin.from("erp_email_messages").insert(toRow(entry, true));
    if (res?.error) {
      // sender_user_id has a foreign key to profiles; retry without it (the actor stays in audit_payload)
      res = await admin.from("erp_email_messages").insert(toRow(entry, false));
    }
    if (res?.error) console.warn("[mail-activity] log failed:", res.error.message);
  } catch (err) {
    console.warn("[mail-activity] log failed:", err);
  }
}

/** Log incoming messages seen in a mailbox; skips ones already logged (by external id). */
export async function logIncomingMail(
  account: MailActivityEntry["account"],
  items: Array<{ externalId: string; from: string; fromName: string; to: string; subject: string; body: string; date: string }>
): Promise<void> {
  if (!items.length) return;
  try {
    const admin = createSupabaseAdminClient() as any;
    const ids = items.map(i => i.externalId);
    const { data: existing } = await admin
      .from("erp_email_messages")
      .select("external_message_id")
      .eq("email_account_id", account.id)
      .eq("direction", "incoming")
      .in("external_message_id", ids);
    const seen = new Set<string>((existing ?? []).map((r: any) => r.external_message_id));
    const fresh = items.filter(i => !seen.has(i.externalId));
    if (!fresh.length) return;
    const rows = fresh.map(i =>
      toRow(
        {
          direction: "incoming",
          account,
          senderName: i.fromName,
          senderEmail: i.from,
          to: i.to,
          subject: i.subject,
          body: i.body,
          externalMessageId: i.externalId,
          occurredAt: i.date
        },
        false
      )
    );
    const res = await admin.from("erp_email_messages").insert(rows);
    if (res?.error) console.warn("[mail-activity] incoming log failed:", res.error.message);
  } catch (err) {
    console.warn("[mail-activity] incoming log failed:", err);
  }
}
