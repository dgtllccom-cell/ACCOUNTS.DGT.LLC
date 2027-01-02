/**
 * The company sends on WhatsApp only what is free (owner, 2-Jan-2027: "I want free, we have no money for this").
 * From the ERP Meta charges nothing for an answer within 24 hours of the person's own message, up to 1,000 a month
 * per number. Everything else is charged, so it is refused here, before Meta hears of it, and the person sends it
 * from their own WhatsApp instead. If the check itself cannot be made, nothing is sent.
 */
const MONTHLY_FREE = 1000;
/** Kept back, so messages on their way at the same moment never pass Meta's limit. */
const KEPT_BACK = 50;
export const FREE_LIMIT = MONTHLY_FREE - KEPT_BACK;
/** A little short of 24 hours, so a message never reaches Meta just too late. */
const WINDOW_MS = 24 * 60 * 60 * 1000 - 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type PaidReason = "WINDOW_CLOSED" | "FREE_LIMIT";
export type FreeState = { reason: PaidReason | null; free_until: string | null; used: number; limit: number };

export async function freeState(supabase: any, chat: { accountId: string; conversationId: string }, now = new Date()): Promise<FreeState> {
  // Meta's month follows the number's own time zone: one day more is counted, never one less.
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - DAY_MS).toISOString();
  const [last, sent] = await Promise.all([
    supabase
      .from("whatsapp_messages")
      .select("sent_at, created_at")
      .eq("conversation_id", chat.conversationId)
      .eq("direction", "inbound")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("whatsapp_account_id", chat.accountId)
      .eq("direction", "outbound")
      .not("external_message_id", "is", null)
      .gte("created_at", since),
  ]);
  if (last.error) throw new Error(last.error.message);
  if (sent.error || typeof sent.count !== "number") throw new Error(sent.error?.message ?? "The free messages of this month could not be counted");

  const wrote = last.data ? Date.parse(last.data.sent_at ?? last.data.created_at) : NaN;
  const until = Number.isFinite(wrote) ? wrote + WINDOW_MS : null;
  const reason: PaidReason | null = until === null || until <= now.getTime() ? "WINDOW_CLOSED" : sent.count >= FREE_LIMIT ? "FREE_LIMIT" : null;
  return { reason, free_until: until === null ? null : new Date(until).toISOString(), used: sent.count, limit: FREE_LIMIT };
}

export const PAID_TEXT: Record<PaidReason, string> = {
  WINDOW_CLOSED: "Not sent, because it would cost money: this person has not written to you in the last 24 hours. Send it free from your own WhatsApp.",
  FREE_LIMIT: "Not sent, because it would cost money: this month's free messages are used up. Send it free from your own WhatsApp.",
};
