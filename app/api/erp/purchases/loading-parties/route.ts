import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiCreated, apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, recordInHierarchyScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { hasRolePermission } from "@/lib/permissions/middleware";
import { isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";
import { allowedRowDomains, rowInSessionDomain } from "@/lib/permissions/domain-scope";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { bookingAccountNumbers } from "@/lib/purchases/loading-party-links";
import { accountByNumber, accountCompanies, type CompanyLite, type LinkedAccount } from "@/lib/accounts/account-companies";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/**
 * Loading parties (Issue #672) of Purchase, Sales and Shipping. The choices are saved per loading entry by the loading
 * routes, which check every company against its account again.
 *   GET ?purchaseOrderId=…  → the booking's DR (purchase) and CR (sales) accounts with their linked companies
 *   GET ?accountQuery=…     → accounts in the user's scope matching a name or code, each with its linked companies
 *                             (Notify Party / Importer / Exporter)
 *   GET ?customerId=…       → the account number of a customer (transport entries of the Shipping side)
 *   POST { accountId, companyId } → links an existing company to an account that lacks it (owner 1-Jan-2027: an account
 *                             without a company could not be used as a party at all)
 */
export const dynamic = "force-dynamic";

type Session = Awaited<ReturnType<typeof requireErpSession>>;
/** The side this login works for: a purchase or sales loading, else the transport entries of Shipping. */
const sideOf = (session: Session, action: "read" | "update") =>
  hasRolePermission(session, "purchases", action) ? "purchases" : hasRolePermission(session, "sales", action) ? "sales" : "shipping_records";

export async function POST(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const side = sideOf(session, "update");
    authorizeApiScope(session, { resource: side, action: "update" });
    const body = z.object({ accountId: z.string().uuid(), companyId: z.string().uuid() }).parse(await req.json());
    const domains = side !== "shipping_records" && !isShippingDomainOnly(session) ? null : allowedRowDomains(session);
    const scope = sessionSqlScope(session);
    const result = await withLocalPg((db) => db.begin(async (sql) => {
      const [account] = await sql`
        select ea.id::text as id from public.enterprise_accounts ea
        where ea.id = ${body.accountId}::uuid and ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")})
          ${domains ? sql`and ea.operational_domain in ${sql(domains)}` : sql``}`;
      if (!account) throw new ApiClientError("This account is not available.", { status: 404, code: "ACCOUNT_NOT_FOUND" });
      const [company] = await sql`
        select c.id::text as id, c.country_id::text as country_id, c.country_branch_id::text as country_branch_id, c.city_branch_id::text as city_branch_id,
          cb.operational_domain as domain
        from public.companies c left join public.city_branches cb on cb.id = c.city_branch_id
        where c.id = ${body.companyId}::uuid and c.deleted_at is null`;
      // the same companies the company list offers this login: its country's, and a branch's company only inside its own branches
      const visible = company && (session.isSuperAdmin || ((!session.countryIds.length || session.countryIds.includes(company.country_id))
        && (!company.city_branch_id || (rowInSessionDomain(session, company.domain ?? "business") && recordInHierarchyScope(session, company as never)))));
      if (!visible) throw new ApiClientError("This company is not available.", { status: 404, code: "COMPANY_NOT_FOUND" });
      const before = (await accountCompanies(sql, [body.accountId]))[body.accountId] ?? [];
      if (!before.some((c) => c.id === body.companyId)) {
        await sql`insert into public.account_companies (account_id, company_id, created_at) values (${body.accountId}::uuid, ${body.companyId}::uuid, now())
          on conflict (account_id, company_id) do nothing`;
        await sql`insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
          values (${session.userId}::uuid, 'loading_parties.company_link', 'enterprise_accounts', ${body.accountId}::uuid, null, ${sql.json({ companyId: body.companyId } as never)})`;
      }
      return { companies: (await accountCompanies(sql, [body.accountId]))[body.accountId] ?? [] };
    }));
    if (!result) throw new ApiClientError("Loading storage is not configured.", { status: 503, code: "STORAGE_UNAVAILABLE" });
    return apiCreated(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const params = req.nextUrl.searchParams;
    const accountQuery = (params.get("accountQuery") ?? "").trim().slice(0, 80);
    const customerId = params.get("customerId");
    // the account search serves the transport entries of the Shipping side too; a purchase order stays with Purchase
    const side = accountQuery || customerId ? sideOf(session, "read") : "purchases";
    const own = side !== "shipping_records";
    authorizeApiScope(session, { resource: side, action: "read" });
    // a Shipping login finds the accounts of its own side only, as in the account list
    const domains = own && !isShippingDomainOnly(session) ? null : allowedRowDomains(session);
    const purchaseOrderId = params.get("purchaseOrderId");
    const lang = (await getRequestLanguage(z.enum(["en", "ur", "ar", "fa", "ps"]).optional().catch(undefined).parse(params.get("lang") ?? undefined))) as SupportedLanguage;
    const locCompanies = (list: CompanyLite[]) => localizeRecordNames(list, "companies", "name", lang);
    const locAccounts = <T extends { id: string; name: string }>(list: T[]) => localizeRecordNames(list, "enterprise_accounts", "name", lang);
    const scope = sessionSqlScope(session);

    const result = await withReadPg(async (sql) => {
      const ownSide = domains ? sql`and ea.operational_domain in ${sql(domains)}` : sql``;
      if (accountQuery) {
        const like = `%${accountQuery.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
        const accounts = await sql`
          select ea.id::text as id, coalesce(ea.account_number, ea.code, '') as no, ea.name
          from public.enterprise_accounts ea
          where ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")})
            and (ea.account_number ilike ${like} or ea.code ilike ${like} or ea.name ilike ${like}) ${ownSide}
          order by ea.name limit 12`;
        const companies = await accountCompanies(sql, accounts.map((a: any) => a.id));
        const named = await locAccounts(accounts.map((a: any) => ({ id: String(a.id), no: String(a.no), name: String(a.name ?? "") })));
        return { accounts: await Promise.all(named.map(async (a) => ({ ...a, companies: await locCompanies(companies[a.id] ?? []) }))) };
      }
      if (customerId) {
        const id = z.string().uuid().parse(customerId);
        const accounts = await sql`
          select ea.id::text as id, coalesce(ea.account_number, ea.code, '') as no, ea.name
          from public.enterprise_accounts ea
          where ea.deleted_at is null and (${sqlScopeCondition(sql, scope, "ea")}) and (ea.id = ${id}::uuid or ea.customer_id = ${id}::uuid) ${ownSide}
          order by ea.created_at limit 5`;
        return { accounts: (await locAccounts(accounts.map((a: any) => ({ id: String(a.id), no: String(a.no), name: String(a.name ?? "") })))).map((a) => ({ ...a, companies: [] })) };
      }
      const orderId = z.string().uuid().parse(purchaseOrderId);
      const [order] = await sql`
        select po.id, po.form_data from public.purchase_orders po
        where po.id = ${orderId}::uuid and po.deleted_at is null and (${sqlScopeCondition(sql, scope, "po")})`;
      if (!order) throw new ApiClientError("This purchase booking is not available.", { status: 404, code: "ORDER_NOT_FOUND" });
      const numbers = bookingAccountNumbers(order.form_data);
      const [dr, cr] = await Promise.all([accountByNumber(sql, numbers.dr), accountByNumber(sql, numbers.cr)]);
      const companies = await accountCompanies(sql, [dr?.id, cr?.id].filter(Boolean) as string[]);
      const side = async (account: LinkedAccount | null) => {
        if (!account) return null;
        const [named] = await locAccounts([{ ...account }]);
        const list = companies[account.id] ?? [];
        return { account: named, companies: await locCompanies(list), defaultCompanyId: (account.companyId && list.some((c) => c.id === account.companyId) ? account.companyId : list[0]?.id) ?? null };
      };
      return { dr: await side(dr), cr: await side(cr) };
    });
    if (!result) throw new ApiClientError("Purchase Loading storage is not configured.", { status: 503, code: "STORAGE_UNAVAILABLE" });
    return apiOk(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
