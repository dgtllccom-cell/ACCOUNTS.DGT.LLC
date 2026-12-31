export const dynamic = "force-dynamic";

import { assertInvestmentVisible } from "@/lib/investment/access";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";

const querySchema = z.object({ code: z.string().trim().min(1).max(120) });

function contactOf(contacts: unknown, kinds: string[]): string | null {
  if (!Array.isArray(contacts)) return null;
  for (const kind of kinds) {
    const hit = contacts.find((c: any) => String(c?.type ?? "").toLowerCase() === kind && String(c?.value ?? "").trim());
    if (hit) return String((hit as any).value).trim();
  }
  return null;
}

/** one line; a place already written in the address is not repeated */
function joinAddress(parts: unknown[]): string | null {
  return parts.map((v) => String(v ?? "").trim()).filter(Boolean)
    .reduce((line, part) => (line.toLowerCase().includes(part.toLowerCase()) ? line : line ? `${line}, ${part}` : part), "") || null;
}

/**
 * Customer (DR) / Sales (CR) account card for the Sales Booking wizard: the account and the company LINKED TO THAT
 * ACCOUNT (enterprise_accounts.company_id, else its first account_companies link). When the account has no linked
 * company, company is null — the branch's own company is never shown in its place. Read-only.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const { code } = querySchema.parse({ code: request.nextUrl.searchParams.get("code") ?? "" });
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const out = await withReadPg(async (sql) => {
      const [a] = await sql`
        select ea.id, ea.code, ea.name, ea.currency, ea.category, ea.operational_domain, ea.kind, ea.status,
               ea.country_id, ea.country_branch_id, ea.city_branch_id, ea.company_id, ea.full_address, ea.contacts,
               c.name as country_name, cu.mobile as customer_mobile, cu.email as customer_email
        from public.enterprise_accounts ea
        left join public.countries c on c.id = ea.country_id
        left join public.customers cu on cu.id = ea.customer_id
        where (ea.code = ${code} or ea.account_number = ${code}) and ea.deleted_at is null
        order by (ea.code = ${code}) desc
        limit 1`;
      if (!a) throw new ApiClientError("Account not found.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "sales", action: "read",
        countryId: a.country_id ?? undefined, countryBranchId: a.country_branch_id ?? undefined, cityBranchId: a.city_branch_id ?? null,
      });

      await assertInvestmentVisible(session, "account", a.id);

      let companyId: string | null = a.company_id ?? null;
      if (!companyId) {
        const [link] = await sql`select company_id from public.account_companies where account_id = ${a.id}::uuid order by created_at limit 1`.catch(() => [] as any[]);
        companyId = link?.company_id ?? null;
      }
      let company: any = null;
      if (companyId) {
        const [co] = await sql`
          select id, name, address, city_name, state_name, country_name, contacts, owner_name, registration_number, tax_number
          from public.companies where id = ${companyId}::uuid and deleted_at is null`;
        if (co) {
          let name = co.name as string;
          try {
            const [loc] = await localizeRecordNames<any>([{ id: co.id, name: co.name }], "companies", "name", lang);
            if (loc?.name) name = loc.name;
          } catch { /* the saved name is shown when no approved translation exists */ }
          company = {
            id: co.id,
            name,
            address: joinAddress([co.address, co.city_name, co.state_name, co.country_name]),
            phone: contactOf(co.contacts, ["mobile", "phone", "office", "whatsapp", "landline"]),
            email: contactOf(co.contacts, ["email", "e-mail", "mail"]),
            country: co.country_name ?? null,
            contactPerson: co.owner_name ?? null,
            registrationNo: co.registration_number ?? null,
            taxNo: co.tax_number ?? null,
          };
        }
      }

      let accountName = a.name as string;
      try {
        const [loc] = await localizeRecordNames<any>([{ id: a.id, name: a.name }], "enterprise_accounts", "name", lang);
        if (loc?.name) accountName = loc.name;
      } catch { /* saved name */ }

      return {
        account: {
          id: a.id,
          code: a.code,
          name: accountName,
          currency: a.currency ?? null,
          countryId: a.country_id ?? null,
          countryBranchId: a.country_branch_id ?? null,
          cityBranchId: a.city_branch_id ?? null,
          operationalDomain: a.operational_domain ?? null,
          country: a.country_name ?? null,
          address: a.full_address ?? null,
          phone: contactOf(a.contacts, ["mobile", "phone", "office", "whatsapp"]) ?? a.customer_mobile ?? null,
          email: contactOf(a.contacts, ["email", "e-mail", "mail"]) ?? a.customer_email ?? null,
        },
        company,
      };
    });
    return apiOk(out);
  } catch (error) {
    return handleApiError(error);
  }
}
