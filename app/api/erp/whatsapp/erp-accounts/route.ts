import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";
import { canEditAccountContacts } from "@/lib/whatsapp/account-contacts";

export const dynamic = "force-dynamic";

async function all(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/**
 * Accounts with their numbers, the owner and the contracts, for the WhatsApp screen. Each person sees only the
 * accounts of their own country or branch. Contract amounts are left out on purpose.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });
    const supabase = createSupabaseAdminClient() as any;
    const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const rows = await all(() =>
      supabase
        .from("enterprise_accounts")
        .select("id, name, account_number, code, contacts, customer_id, company_id, country_id, country_branch_id, city_branch_id")
        .is("deleted_at", null),
    );
    const matched = rows
      .filter((a) => canSeeWhatsAppRow(session, a))
      .filter((a) => !q || [a.name, a.account_number, a.code].some((v) => String(v ?? "").toLowerCase().includes(q)))
      .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")))
      .slice(0, 40);
    // Names are shown in the viewer's language when a translation is saved.
    const visible: any[] = await localizeJoinedNames<any>(matched, lang, [{ idField: "id", nameField: "name", table: "enterprise_accounts", field: "name" }]).catch(() => matched);

    const customerIds = [...new Set(visible.map((a) => a.customer_id).filter(Boolean))];
    const companyIds = [...new Set(visible.map((a) => a.company_id).filter(Boolean))];
    const partyIds = [...new Set([...visible.map((a) => a.id), ...customerIds, ...companyIds])];

    const [customers, companies, contracts] = await Promise.all([
      customerIds.length
        ? supabase.from("customers").select("id, customer_name, contact_person, mobile, whatsapp, email").in("id", customerIds).then((r: any) => r.data ?? [])
        : [],
      companyIds.length
        ? supabase.from("companies").select("id, name, owner_name, contacts").in("id", companyIds).then((r: any) => r.data ?? [])
        : [],
      partyIds.length
        ? supabase
            .from("erp_contract_register_v")
            .select("party_id, contract_no, contract_type, party_role, contract_date, expiry_date, source_status, goods, country_id, country_branch_id, city_branch_id")
            .in("party_id", partyIds)
            .then((r: any) => r.data ?? [])
        : [],
    ]);
    const customerById = new Map<string, any>(customers.map((c: any) => [c.id, c]));
    const companyById = new Map<string, any>(companies.map((c: any) => [c.id, c]));

    const result = visible.map((a) => {
      const customer = a.customer_id ? customerById.get(a.customer_id) : null;
      const company = a.company_id ? companyById.get(a.company_id) : null;
      const ids = [a.id, a.customer_id, a.company_id].filter(Boolean);
      return {
        id: a.id,
        name: a.name,
        accountNumber: a.account_number ?? a.code ?? "",
        contacts: Array.isArray(a.contacts) ? a.contacts.filter((c: any) => c && typeof c.value === "string") : [],
        owner: customer || company
          ? {
              name: customer?.customer_name ?? company?.owner_name ?? "",
              person: customer?.contact_person ?? "",
              company: company?.name ?? "",
              whatsapp: customer?.whatsapp ?? "",
              mobile: customer?.mobile ?? "",
              email: customer?.email ?? "",
              companyContacts: Array.isArray(company?.contacts) ? company.contacts.filter((c: any) => c && typeof c.value === "string") : [],
            }
          : null,
        contracts: contracts
          .filter((c: any) => ids.includes(c.party_id) && canSeeWhatsAppRow(session, c))
          .map((c: any) => ({
            no: c.contract_no ?? "",
            type: c.contract_type ?? "",
            role: c.party_role ?? "",
            date: c.contract_date ?? null,
            expiry: c.expiry_date ?? null,
            status: c.source_status ?? "",
            goods: c.goods ?? "",
          })),
      };
    });

    return apiOk({ accounts: result, canEdit: canEditAccountContacts(session) });
  } catch (error) {
    return handleApiError(error);
  }
}
