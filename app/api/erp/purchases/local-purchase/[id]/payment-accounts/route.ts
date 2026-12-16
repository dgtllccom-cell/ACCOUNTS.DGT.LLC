export const dynamic = "force-dynamic";

import { sqlInvestmentAccountVisible } from "@/lib/investment/access";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope, sqlHierarchyScopeCondition } from "@/lib/api/scope-middleware";
import { allowedRowDomains } from "@/lib/permissions/domain-scope";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";

/**
 * Credit (Cash / Bank) accounts a Local Purchase payment may be paid from: the ledgers of the bill's country that the user may
 * see, cash / bank / hawala accounts first. One light query (the ledger report endpoint also computes every balance and took
 * close to a minute on DEV). The payment API re-checks the chosen ledger against the bill's scope when it posts.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    z.string().uuid().parse(id);
    const q = String(request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const rows = await withLocalPg(async (sql) => {
      const [bill] = await sql`select country_id, country_branch_id, city_branch_id, sales_account_no from public.local_purchases where id = ${id}::uuid and deleted_at is null`;
      if (!bill) throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
      authorizeApiScope(session, { resource: "purchases", action: "read", countryId: bill.country_id, countryBranchId: bill.country_branch_id, cityBranchId: bill.city_branch_id ?? null });
      authorizeApiScope(session, { resource: "ledgers", action: "read", countryId: bill.country_id, countryBranchId: bill.country_branch_id, cityBranchId: bill.city_branch_id ?? null });

      const allowedDomains = allowedRowDomains(session);
      const domainCond = allowedDomains
        ? sql`coalesce((select ea.operational_domain from public.enterprise_accounts ea where ea.id = l.enterprise_account_id), 'business') = any(${allowedDomains}::text[])`
        : sql`true`;
      const like = q ? `%${q.replace(/[%_\\]/g, (m) => "\\" + m)}%` : null;
      return sql`
        select l.id, l.code, l.name, l.currency, l.current_balance::float8 as balance
        from public.ledgers l
        where l.deleted_at is null and coalesce(l.is_active, true)
          and l.country_id = ${bill.country_id}
          and coalesce(l.code, '') <> ${String(bill.sales_account_no || "")}
          and ${session.isSuperAdmin ? sql`true` : sqlHierarchyScopeCondition(sql, session, "l")}
          and ${domainCond}
          and ${sqlInvestmentAccountVisible(sql, session, "l.enterprise_account_id")}
          and (${like ? sql`(l.code ilike ${like} or l.name ilike ${like})` : sql`true`})
        order by case when (l.name ~* '(cash|bank|hawala|نقد|کیش|بینک|حوالہ)' or l.code ~* '(cash|bank)') then 0 else 1 end,
                 case when l.country_branch_id = ${bill.country_branch_id} then 0 else 1 end,
                 l.code
        limit 300`;
    });
    const localized = await localizeRecordNames(rows as any[], "ledgers", "name", lang).catch(() => rows as any[]);
    return apiOk({
      accounts: (localized as any[]).map((r) => ({ id: r.id, code: r.code, name: r.name, currency: r.currency, balance: Number(r.balance) || 0 })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
