import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * GET /api/erp/mail-management/activity?box=sent|received&mailbox=<email>&q=<text>&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Super Admin only: every mail sent / received in any branch mailbox, with who and when.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) {
      return NextResponse.json({ error: "Only the Super Admin can view mail activity" }, { status: 403 });
    }

    const sp = new URL(request.url).searchParams;
    const box = sp.get("box") === "received" ? "incoming" : "outgoing";
    const mailbox = (sp.get("mailbox") || "").trim().toLowerCase();
    const q = (sp.get("q") || "").trim().replace(/[%,()]/g, " ");
    const from = sp.get("from");
    const to = sp.get("to");

    const admin = createSupabaseAdminClient() as any;
    let query = admin
      .from("erp_email_messages")
      .select(
        "id, direction, email_account_id, country_id, country_branch_id, city_branch_id, sender_user_id, sender_name, sender_email, recipient_to, recipient_cc, recipient_bcc, subject, body, delivery_status, sent_at, received_at, created_at, audit_payload"
      )
      .eq("direction", box)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(300);

    if (from) query = query.gte("created_at", `${from}T00:00:00Z`);
    if (to) query = query.lte("created_at", `${to}T23:59:59Z`);
    if (q) query = query.or(`subject.ilike.%${q}%,sender_email.ilike.%${q}%,recipient_to.ilike.%${q}%`);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const accountIds = Array.from(new Set((data ?? []).map((r: any) => r.email_account_id).filter(Boolean)));
    const cityIds = Array.from(new Set((data ?? []).map((r: any) => r.city_branch_id).filter(Boolean)));
    const countryIds = Array.from(new Set((data ?? []).map((r: any) => r.country_id).filter(Boolean)));

    const [accounts, cities, countries] = await Promise.all([
      accountIds.length ? admin.from("erp_email_accounts").select("id, email_address, display_name").in("id", accountIds) : { data: [] },
      cityIds.length ? admin.from("city_branches").select("id, name").in("id", cityIds) : { data: [] },
      countryIds.length ? admin.from("countries").select("id, name").in("id", countryIds) : { data: [] }
    ]);
    const accMap = new Map<string, any>((accounts.data ?? []).map((a: any) => [a.id, a]));
    const cityMap = new Map<string, any>((cities.data ?? []).map((a: any) => [a.id, a]));
    const countryMap = new Map<string, any>((countries.data ?? []).map((a: any) => [a.id, a]));

    let items = (data ?? []).map((r: any) => {
      const acc = accMap.get(r.email_account_id);
      const mailboxEmail = acc?.email_address ?? r.audit_payload?.mailbox ?? "";
      return {
        id: r.id,
        mailbox: mailboxEmail,
        branch: cityMap.get(r.city_branch_id)?.name ?? "",
        country: countryMap.get(r.country_id)?.name ?? "",
        user: r.audit_payload?.actorName ?? r.sender_name ?? "",
        fromEmail: r.sender_email ?? "",
        to: r.recipient_to ?? "",
        cc: r.recipient_cc ?? "",
        subject: r.subject,
        preview: String(r.body ?? "").slice(0, 200),
        status: r.delivery_status,
        at: r.sent_at ?? r.received_at ?? r.created_at
      };
    });
    if (mailbox) items = items.filter((i: any) => i.mailbox.toLowerCase().includes(mailbox));

    const mailboxes = Array.from(new Set(items.map((i: any) => i.mailbox).filter(Boolean)));
    return NextResponse.json({ items, mailboxes });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "mail_activity_failed" }, { status: 500 });
  }
}
