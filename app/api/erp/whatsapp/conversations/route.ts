import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withAccountNames } from "@/lib/whatsapp/account-names";
import { canonicalWhatsAppPhone } from "@/lib/whatsapp/phone";
import { matchCustomerByPhone } from "@/lib/whatsapp/customer-match";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { pickAccount } from "@/lib/whatsapp/outbound";
import { canSeeWhatsAppRow, limitToViewer } from "@/lib/whatsapp/visibility";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });

    const { searchParams } = request.nextUrl;
    const status = searchParams.get("status");           // open|assigned|resolved|spam|all
    const accountId = searchParams.get("accountId");
    const assignedUserId = searchParams.get("assignedUserId");
    const countryId = searchParams.get("countryId");
    const cityBranchId = searchParams.get("cityBranchId");
    const search = searchParams.get("search");
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 25)));
    const offset = (page - 1) * limit;

    const supabase = createSupabaseAdminClient();

    let query = (supabase as any)
      .from("whatsapp_conversations")
      .select(`
        id, status, unread_count, last_message_text, last_message_at, last_message_dir,
        labels, created_at, updated_at,
        whatsapp_accounts:whatsapp_account_id(id, display_name, phone_number),
        whatsapp_contacts:contact_id(
          id, phone_number, wa_profile_name, display_name, customer_id, labels
        ),
        assigned_profiles:assigned_user_id(id, full_name),
        countries:country_id(id, name),
        city_branches:city_branch_id(id, name, city_name)
      `, { count: "exact" })
      .is("deleted_at", null)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .range(offset, offset + limit - 1);

    // Scope filters
    query = limitToViewer(query, session);

    // Optional filters
    if (status && status !== "all") query = query.eq("status", status);
    if (searchParams.get("unread") === "1") query = query.gt("unread_count", 0);
    if (accountId) query = query.eq("whatsapp_account_id", accountId);
    if (assignedUserId) query = query.eq("assigned_user_id", assignedUserId);
    if (countryId) query = query.eq("country_id", countryId);
    if (cityBranchId) query = query.eq("city_branch_id", cityBranchId);

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);

    const lang = await getRequestLanguage(searchParams.get("lang"));
    let results: any[] = data ?? [];
    try {
      const flat = results.map((r: any) => ({
        assigned_user_id: r.assigned_profiles?.id, assignedNameFlat: r.assigned_profiles?.full_name,
        country_id: r.countries?.id, countryNameFlat: r.countries?.name,
        city_branch_id: r.city_branches?.id, cityBranchNameFlat: r.city_branches?.name
      }));
      const localizedFlat = await localizeJoinedNames<any>(flat, lang, [
        { idField: "assigned_user_id", nameField: "assignedNameFlat", table: "profiles", field: "full_name" },
        { idField: "country_id", nameField: "countryNameFlat", table: "countries", field: "name" },
        { idField: "city_branch_id", nameField: "cityBranchNameFlat", table: "city_branches", field: "name" }
      ]);
      results = results.map((r: any, i: number) => ({
        ...r,
        assigned_profiles: r.assigned_profiles ? { ...r.assigned_profiles, full_name: localizedFlat[i].assignedNameFlat } : r.assigned_profiles,
        countries: r.countries ? { ...r.countries, name: localizedFlat[i].countryNameFlat } : r.countries,
        city_branches: r.city_branches ? { ...r.city_branches, name: localizedFlat[i].cityBranchNameFlat } : r.city_branches
      }));
    } catch {
      // keep original names
    }

    results = await withAccountNames(supabase, session, results, lang);

    // Client-side search filter (account name or number, contact name, phone)
    if (search) {
      const s = search.toLowerCase();
      results = results.filter((conv: any) => {
        const contact = conv.whatsapp_contacts;
        return (
          conv.erp_accounts.some((a: any) => `${a.name} ${a.number} ${a.code}`.toLowerCase().includes(s)) ||
          contact?.display_name?.toLowerCase().includes(s) ||
          contact?.wa_profile_name?.toLowerCase().includes(s) ||
          contact?.phone_number?.includes(s) ||
          conv.last_message_text?.toLowerCase().includes(s)
        );
      });
    }

    return apiOk({
      conversations: results,
      pagination: { page, limit, total: count ?? 0, pages: Math.ceil((count ?? 0) / limit) }
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "create" });

    const body = await request.json();
    const { phone, name } = z.object({ phone: z.string().min(7).max(25), name: z.string().trim().max(200).optional() }).parse(body);

    const supabase = createSupabaseAdminClient();

    // 1. The number this person writes from: their own, or the company's
    const account = await pickAccount(supabase, session);
    if (!account) {
      // Nothing can be sent until a WhatsApp Business number is connected (Messages → WhatsApp → Setup → Connect Account).
      return apiError("NO_WHATSAPP_NUMBER", "No WhatsApp Business number is connected for your scope yet. Open WhatsApp Setup → Connect Account.", 409);
    }

    // 2. Normalize and check if contact exists
    const normalizedPhone = canonicalWhatsAppPhone(phone);
    if (!normalizedPhone) return apiError("BAD_NUMBER", "Choose a valid international WhatsApp number", 422);

    let { data: contact, error: contactError } = await (supabase as any)
      .from("whatsapp_contacts")
      .select("id, customer_id, display_name")
      .eq("whatsapp_account_id", account.id)
      .in("phone_number", [normalizedPhone, normalizedPhone.slice(1)])
      .is("deleted_at", null)
      .maybeSingle();
    if (contactError) throw new Error(contactError.message);

    if (!contact) {
      // Look up ERP customer by phone/whatsapp (ERP sessions are not database sessions)
      const erpCustomer = await matchCustomerByPhone(createSupabaseAdminClient(), normalizedPhone, account.country_id ?? null);

      // Create new contact
      const { data: newContact, error: createContactErr } = await (supabase as any)
        .from("whatsapp_contacts")
        .insert({
          whatsapp_account_id: account.id,
          phone_number: normalizedPhone,
          wa_profile_name: erpCustomer ? erpCustomer.customer_name : (name || normalizedPhone),
          display_name: erpCustomer ? erpCustomer.customer_name : (name || normalizedPhone),
          customer_id: erpCustomer ? erpCustomer.id : null
        })
        .select("id")
        .single();
      if (createContactErr) throw new Error(createContactErr.message);
      contact = newContact;
    } else if (name && (!contact.display_name || contact.display_name.replace(/\D/g, "") === normalizedPhone.replace(/\D/g, ""))) {
      // The chat was started from a bare number earlier: show the ERP account's name now that it is known.
      await (supabase as any).from("whatsapp_contacts").update({ display_name: name }).eq("id", contact.id);
    }

    // 3. Create or find conversation
    let { data: conv } = await (supabase as any)
      .from("whatsapp_conversations")
      .select("id, country_id, country_branch_id, city_branch_id")
      .eq("whatsapp_account_id", account.id)
      .eq("contact_id", contact.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (conv && !canSeeWhatsAppRow(session, conv)) {
      return apiError("CHAT_ELSEWHERE", "This person already has a chat with the head office or another branch.", 409);
    }

    if (!conv) {
      const { data: newConv, error: createConvErr } = await (supabase as any)
        .from("whatsapp_conversations")
        .insert({
          whatsapp_account_id: account.id,
          contact_id: contact.id,
          status: "open",
          unread_count: 0,
          country_id: account.country_id,
          country_branch_id: account.country_branch_id,
          city_branch_id: account.city_branch_id
        })
        .select("id")
        .single();
      if (createConvErr) throw new Error(createConvErr.message);
      conv = newConv;
    }

    return apiOk({ conversationId: conv.id });
  } catch (error) {
    return handleApiError(error);
  }
}
