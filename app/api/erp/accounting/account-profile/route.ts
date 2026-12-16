import { sqlInvestmentAccountVisible } from "@/lib/investment/access";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/**
 * Account profile for bills (Local Sales A4 / account cards): the account's address and contact, and its linked companies
 * (legal name, TRN, address) — from enterprise_accounts, customers and account_companies / companies. Read only, scoped.
 *   GET ?ids=<uuid>,<uuid>
 */
export const dynamic = "force-dynamic";

const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? Object.values(v as object).filter((x) => typeof x === "string" && x).join(", ") : String(v));

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "read" });
    const ids = z.array(z.string().uuid()).max(10).parse(
      (req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    );
    const scope = sessionSqlScope(session);
    const lang = (await getRequestLanguage(z.enum(["en", "ur", "ar", "fa", "ps"]).optional().catch(undefined).parse(req.nextUrl.searchParams.get("lang") ?? undefined))) as SupportedLanguage;
    const profiles = await withReadPg(async (sql) => {
      if (!ids.length) return [];
      const accounts = await sql`
        select ea.id::text as id, ea.full_address, ea.account_address, cu.mobile, cu.whatsapp, cu.email, cu.company_name as customer_company
        from public.enterprise_accounts ea
        left join public.customers cu on cu.id = ea.customer_id
        where ea.id = any(${ids}::uuid[]) and ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")})
          and ${sqlInvestmentAccountVisible(sql, session, "ea.id")}`;
      const companies = await sql`
        select x.account_id::text as account_id, c.id::text as id, coalesce(c.legal_name, c.name) as name, coalesce(c.tax_number, '') as tax_number,
               c.address, coalesce(c.city_name, '') as city, coalesce(c.country_name, '') as country
        from (
          select ac.account_id, ac.company_id, ac.created_at from public.account_companies ac where ac.account_id = any(${ids}::uuid[])
          union
          select ea.id, ea.company_id, ea.created_at from public.enterprise_accounts ea where ea.id = any(${ids}::uuid[]) and ea.company_id is not null
        ) x join public.companies c on c.id = x.company_id and c.deleted_at is null
        order by x.created_at nulls last`;
      // company names in the viewer's language (business data keeps its stored value when no translation exists)
      const named = await localizeRecordNames((companies as any[]).map((c) => ({ ...c, name: String(c.name ?? "") })), "companies", "name", lang);
      return (accounts as any[]).map((a) => {
        const list = named.filter((c: any) => c.account_id === a.id);
        const first = list[0];
        return {
          id: a.id,
          address: text(a.full_address) || text(a.account_address),
          mobile: text(a.mobile) || text(a.whatsapp),
          email: text(a.email),
          companyName: first?.name || text(a.customer_company),
          companyTrn: first?.tax_number || "",
          companyAddress: first ? text(first.address) || [first.city, first.country].filter(Boolean).join(", ") : "",
          companies: list.map((c) => ({ name: c.name, trn: c.tax_number, address: text(c.address) })),
        };
      });
    });
    return apiOk({ profiles: profiles ?? [] });
  } catch (error) {
    return handleApiError(error);
  }
}
