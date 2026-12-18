import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";
import { buildDirectory, splitNumbers, type DirectoryEntry } from "@/lib/whatsapp/directory";
import { callingCode, toInternational } from "@/lib/whatsapp/phone";

// Read live from accounts and customers, so nothing is copied and a new account appears by itself.
export const dynamic = "force-dynamic";

/** Every row of a query, past the API's 1000-row page. */
async function all(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });
    const supabase = createSupabaseAdminClient() as any;
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const [accounts, customers, countries, branches, companies] = await Promise.all([
      all(() => supabase.from("enterprise_accounts").select("id, name, customer_id, company_id, contacts, country_id, country_branch_id, city_branch_id").is("deleted_at", null)),
      all(() => supabase.from("customers").select("id, customer_name, mobile, whatsapp, country_id").is("deleted_at", null)),
      all(() => supabase.from("countries").select("id, name, iso2, phone_code")),
      all(() => supabase.from("city_branches").select("id, name, city_name")),
      // The contract party's own numbers (owner, office) belong to its account.
      all(() => supabase.from("companies").select("id, contacts")),
    ]);
    const codeOf = new Map(countries.map((c) => [c.id, callingCode(c.phone_code, c.iso2)]));
    const companyById = new Map(companies.map((c) => [c.id, c]));
    // Every number comes out as +<country code><number>; a number without a code gets its country's.
    const international = (values: string[], countryId: string | null) =>
      values.map((v) => toInternational(v, codeOf.get(countryId) ?? "")).filter((v): v is string => !!v);

    const visibleAccounts = accounts.filter((a) => canSeeWhatsAppRow(session, a));
    // A branch sees a customer through its own accounts; a country admin sees the whole country.
    const linked = new Map(visibleAccounts.filter((a) => a.customer_id).map((a) => [a.customer_id, a]));
    const visibleCustomers = customers.filter((c) => linked.has(c.id) || canSeeWhatsAppRow(session, { country_id: c.country_id }));

    const names = <T extends Record<string, any>>(rows: T[], idField: string, nameField: string, table: string, field: string) =>
      localizeJoinedNames<T>(rows, lang, [{ idField, nameField, table, field }]).catch(() => rows);
    const [accountRows, customerRows, countryRows, branchRows] = await Promise.all([
      names(visibleAccounts, "id", "name", "enterprise_accounts", "name"),
      names(visibleCustomers, "id", "customer_name", "customers", "customer_name"),
      names(countries, "id", "name", "countries", "name"),
      names(branches.map((b) => ({ ...b, name: b.name || b.city_name })), "id", "name", "city_branches", "name"),
    ]);
    const countryName = new Map(countryRows.map((c) => [c.id, c.name]));
    const branchName = new Map(branchRows.map((b) => [b.id, b.name]));
    const place = (countryId: string | null, branchId: string | null) => ({
      countryId,
      country: countryName.get(countryId) ?? "",
      branch: branchName.get(branchId) ?? "",
    });

    const phoneTypes = new Set(["whatsapp", "mobile"]);
    const entries: DirectoryEntry[] = [
      ...accountRows.map((a: any) => ({
        name: a.name ?? "",
        numbers: international(
          [...(Array.isArray(a.contacts) ? a.contacts : []), ...(Array.isArray(companyById.get(a.company_id)?.contacts) ? companyById.get(a.company_id).contacts : [])]
            .filter((c: any) => phoneTypes.has(String(c?.type).toLowerCase()))
            .flatMap((c: any) => splitNumbers(c.value)),
          a.country_id,
        ),
        ...place(a.country_id, a.city_branch_id),
      })),
      ...customerRows.map((c: any) => ({
        name: c.customer_name ?? "",
        numbers: international([...splitNumbers(c.whatsapp), ...splitNumbers(c.mobile)], c.country_id),
        ...place(c.country_id, linked.get(c.id)?.city_branch_id ?? null),
      })),
    ];

    return apiOk({ rows: buildDirectory(entries) });
  } catch (error) {
    return handleApiError(error);
  }
}
