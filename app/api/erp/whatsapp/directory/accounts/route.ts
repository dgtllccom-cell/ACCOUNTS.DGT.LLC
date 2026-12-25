import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { t } from "@/lib/i18n/ui";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";
import { buildAccountDirectory } from "@/lib/whatsapp/account-directory";
import { callingCode } from "@/lib/whatsapp/phone";

// Read live from accounts, customers and companies, so nothing is copied and a new account appears by itself.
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

/** Rows by id, in slices that fit the request URL. */
async function byIds(table: string, columns: string, ids: string[]): Promise<any[]> {
  const supabase = createSupabaseAdminClient() as any;
  const rows: any[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from(table).select(columns).in("id", ids.slice(i, i + 150));
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
  }
  return rows;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });
    const supabase = createSupabaseAdminClient() as any;
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const [accounts, customers, companies, countries, mainBranches, cityBranches, categories] = await Promise.all([
      all(() => supabase.from("enterprise_accounts").select(
        "id, account_number, name, category, category_id, contacts, customer_id, company_id, country_id, country_branch_id, city_branch_id, address_country_id, address_state_id, address_city_id, full_address, account_address",
      ).is("deleted_at", null)),
      all(() => supabase.from("customers").select("id, customer_name, company_name, mobile, whatsapp, email, address, country_id, state_province_id, city_id").is("deleted_at", null)),
      all(() => supabase.from("companies").select("id, name, owner_name, owner_person_id, contacts, country_id, address_country_id").is("deleted_at", null)),
      all(() => supabase.from("countries").select("id, name, iso2, phone_code")),
      all(() => supabase.from("country_branches").select("id, name")),
      all(() => supabase.from("city_branches").select("id, name, city_name")),
      all(() => supabase.from("account_categories").select("id, code, name, is_active, deleted_at")),
    ]);

    const visibleAccounts = accounts.filter((a) => canSeeWhatsAppRow(session, a));
    // A branch sees a customer through its own accounts; a country admin sees the whole country.
    const linked = new Set(visibleAccounts.map((a) => a.customer_id).filter(Boolean));
    const visibleCompanyIds = new Set(visibleAccounts.map((a) => a.company_id).filter(Boolean));
    for (const company of companies) if (visibleCompanyIds.has(company.id) && company.owner_person_id) linked.add(company.owner_person_id);
    const visibleCustomers = customers.filter((c) => linked.has(c.id) || canSeeWhatsAppRow(session, { country_id: c.country_id }));

    const stateIds = [...new Set([...visibleAccounts.map((a) => a.address_state_id), ...visibleCustomers.map((c) => c.state_province_id)].filter(Boolean))] as string[];
    const cityIds = [...new Set([...visibleAccounts.map((a) => a.address_city_id), ...visibleCustomers.map((c) => c.city_id)].filter(Boolean))] as string[];
    const [states, cities] = await Promise.all([byIds("states_provinces", "id, name", stateIds), byIds("cities", "id, name", cityIds)]);

    const names = <T extends Record<string, any>>(rows: T[], table: string, field = "name") =>
      localizeJoinedNames<T>(rows, lang, [{ idField: "id", nameField: field, table, field }]).catch(() => rows);
    const [accountRows, customerRows, countryRows, mainRows, cityRows, stateRows, cityNameRows] = await Promise.all([
      names(visibleAccounts, "enterprise_accounts"),
      names(visibleCustomers, "customers", "customer_name"),
      names(countries, "countries"),
      names(mainBranches, "country_branches"),
      names(cityBranches.map((b) => ({ ...b, name: b.name || b.city_name })), "city_branches"),
      names(states, "states_provinces"),
      names(cities, "cities"),
    ]);

    // An active category wins over a removed one with the same code.
    const live = categories.filter((c) => !c.deleted_at && c.is_active !== false);
    const categoriesByCode = new Map<string, string>();
    for (const c of [...categories, ...live]) if (c.code && c.name) categoriesByCode.set(String(c.code), c.name);

    const rows = buildAccountDirectory({
      accounts: accountRows,
      customers: customerRows,
      companies,
      countries: new Map(countryRows.map((c: any) => [c.id, { name: c.name, code: callingCode(c.phone_code, c.iso2) }])),
      mainBranches: new Map(mainRows.map((b: any) => [b.id, b.name])),
      cityBranches: new Map(cityRows.map((b: any) => [b.id, b.name])),
      states: new Map(stateRows.map((s: any) => [s.id, s.name])),
      cities: new Map(cityNameRows.map((c: any) => [c.id, c.name])),
      categoriesById: new Map(categories.filter((c) => c.name).map((c) => [c.id, c.name])),
      categoriesByCode,
      customerLabel: t(lang, "wa.dir_customer" as any, "Customer"),
    });
    return apiOk({ rows });
  } catch (error) {
    return handleApiError(error);
  }
}
