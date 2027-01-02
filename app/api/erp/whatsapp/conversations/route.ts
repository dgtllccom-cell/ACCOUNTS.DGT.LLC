import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withAccountNames } from "@/lib/whatsapp/account-names";
import { canonicalWhatsAppPhone } from "@/lib/whatsapp/phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ChatElsewhereError, openChat, pickAccount } from "@/lib/whatsapp/outbound";
import { limitToViewer } from "@/lib/whatsapp/visibility";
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
          id, phone_number, wa_profile_name, display_name, customer_id, linked_account_id, labels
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

    // 2. Their contact and chat, found or made
    if (!canonicalWhatsAppPhone(phone)) return apiError("BAD_NUMBER", "Choose a valid international WhatsApp number", 422);
    try {
      const chat = await openChat(supabase, account, phone, session, name);
      return apiOk({ conversationId: chat.conversationId });
    } catch (error) {
      if (error instanceof ChatElsewhereError) return apiError(error.code, error.message, 409);
      throw error;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
