import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";
import { buildDirectory, splitNumbers, type DirectoryEntry } from "@/lib/whatsapp/directory";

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

    const [accounts, customers, countries, branches] = await Promise.all([
      all(() => supabase.from("enterprise_accounts").select("id, name, customer_id, contacts, country_id, country_branch_id, city_branch_id").is("deleted_at", null)),
      all(() => supabase.from("customers").select("id, customer_name, mobile, whatsapp, country_id").is("deleted_at", null)),
      all(() => supabase.from("countries").select("id, name")),
      all(() => supabase.from("city_branches").select("id, name, city_name")),
    ]);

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
        numbers: (Array.isArray(a.contacts) ? a.contacts : [])
          .filter((c: any) => phoneTypes.has(String(c?.type).toLowerCase()))
          .flatMap((c: any) => splitNumbers(c.value)),
        ...place(a.country_id, a.city_branch_id),
      })),
      ...customerRows.map((c: any) => ({
        name: c.customer_name ?? "",
        numbers: [...splitNumbers(c.whatsapp), ...splitNumbers(c.mobile)],
        ...place(c.country_id, linked.get(c.id)?.city_branch_id ?? null),
      })),
    ];

    return apiOk({ rows: buildDirectory(entries) });
  } catch (error) {
    return handleApiError(error);
  }
}
