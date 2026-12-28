import { accountReach } from "@/lib/accounts/account-contact";
import { sqlInvestmentAccountVisible } from "@/lib/investment/access";
import { assertNotShippingOnly } from "@/lib/permissions/shipping-explicit-gate";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { assertFinancialAccess } from "@/lib/permissions/middleware";
import { authorizeApiScope, recordInSessionScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { allowedRowDomains } from "@/lib/permissions/domain-scope";
import { withLocalPg } from "@/lib/db/local-postgres";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields } from "@/lib/i18n/localize-records";

/**
 * Outstanding / Recovery ledger report.
 * Reads the ledger_outstanding_v view with joined branch, country, and account metadata.
 * Scoped to the caller's country/branch according to ERP RBAC rules.
 *
 *   GET /api/erp/accounting/reports/ledger/outstanding
 *        ?countryId=<uuid>      (optional filter; super admin cross-country)
 *        &branchId=<uuid>       (optional filter)
 *        &overdueDays=<n>       (optional; only rows aged >= n days)
 *        &side=all|debit|credit (optional; receivable=debit, payable=credit)
 *        &currency=<ISO>        (optional; every figure is in ONE currency - the one asked for, the only one present, else the one with most ledgers)
 *
 * Scope = the shared rule (sessionSqlScope): a branch login stays on its branch, a country login on its country, only global scope sees everything.
 * Receivable / payable / overdue amounts are NEVER added across currencies; the response lists the other currencies so the screen can offer them.
 */
const querySchema = z.object({
  countryId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  overdueDays: z.coerce.number().int().min(0).optional(),
  side: z.enum(["all", "debit", "credit"]).optional().default("all"),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3,5}$/).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertFinancialAccess(session);
    assertNotShippingOnly(session);
    authorizeApiScope(session, { resource: "reports", action: "read" });
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const q = querySchema.parse({
      countryId: request.nextUrl.searchParams.get("countryId") ?? undefined,
      branchId: request.nextUrl.searchParams.get("branchId") ?? undefined,
      overdueDays: request.nextUrl.searchParams.get("overdueDays") ?? undefined,
      side: request.nextUrl.searchParams.get("side") ?? undefined,
      currency: request.nextUrl.searchParams.get("currency") || undefined,
    });

    const rowsRaw = await withLocalPg(async (sql) => {
      // ONE scope rule. The old OR of country / main-branch / city-branch ids widened a branch login to its whole country (its session also carries the
      // parent ids) and let a login with empty lists through; an explicit country filter now narrows INSIDE the scope instead of being ignored.
      const scopeCond = sqlScopeCondition(sql, sessionSqlScope(session), "v");
      const countryCond = q.countryId ? sql`v.country_id = ${q.countryId}` : sql`true`;

      const branchCond = q.branchId
        ? sql`(v.city_branch_id = ${q.branchId} or v.country_branch_id = ${q.branchId})`
        : sql`true`;

      // One operational-domain rule: a Business login never sees Shipping-branch ledgers (and vice-versa).
      const domains = allowedRowDomains(session);
      const domainCond = domains
        ? sql`(v.city_branch_id is null or coalesce(cib.operational_domain, 'business') = any(${domains}::text[]))`
        : sql`true`;

      return sql`
        select
          v.id,
          v.scope,
          v.country_id,
          c.name as country_name,
          v.country_branch_id,
          cb.name as country_branch_name,
          cb.code as country_branch_code,
          v.city_branch_id,
          cib.name as city_branch_name,
          cib.code as city_branch_code,
          v.account_id,
          ea.account_number,
          ea.kind as account_type,
          ea.status as account_status,
          holder.contacts,
          cu.mobile as customer_mobile, cu.whatsapp as customer_whatsapp, cu.email as customer_email, hc.phone_code, hc.iso2,
          v.code,
          v.name,
          v.currency,
          v.opening_balance,
          v.current_balance,
          v.debit_total,
          v.credit_total,
          -- the day of the last entry itself: the balance snapshots the view reads are missing for some accounts and late for others
          to_char(greatest(v.last_movement_date, mv.day), 'YYYY-MM-DD') as last_movement_date,
          (current_date - greatest(v.last_movement_date, mv.day)) as days_since_movement
        from public.ledger_outstanding_v v
        left join lateral (
          select greatest(
            (select max(re.entry_date::date) from public.roznamcha_lines rl join public.roznamcha_entries re on re.id = rl.roznamcha_entry_id where rl.ledger_id = v.id and re.deleted_at is null),
            (select max(lpb.entry_date::date) from public.ledger_posting_lines lpl join public.ledger_posting_batches lpb on lpb.id = lpl.batch_id where lpl.ledger_id = v.id and lpb.deleted_at is null)
          ) as day
        ) mv on true
        left join public.countries c on c.id = v.country_id
        left join public.country_branches cb on cb.id = v.country_branch_id
        left join public.city_branches cib on cib.id = v.city_branch_id
        left join public.enterprise_accounts ea on ea.id = v.account_id
        -- a ledger of the account setup points to its account here; v.account_id is the older link and mostly empty
        left join public.ledgers lg on lg.id = v.id
        left join public.enterprise_accounts holder on holder.id = coalesce(lg.enterprise_account_id, v.account_id)
        left join public.countries hc on hc.id = coalesce(holder.country_id, v.country_id)
        left join public.customers cu on cu.id = holder.customer_id and cu.deleted_at is null
        where ${scopeCond} and ${countryCond} and ${branchCond} and ${domainCond}
          and ${sqlInvestmentAccountVisible(sql, session, "coalesce(lg.enterprise_account_id, v.account_id)")}
        order by days_since_movement desc nulls last, v.current_balance desc
      `;
    });

    let rows: any[] = [];

    if (rowsRaw && Array.isArray(rowsRaw)) {
      rows = rowsRaw.map((r: any) => {
        const bal = Number(r.current_balance ?? 0);
        const debitTotal = Number(r.debit_total ?? 0);
        const creditTotal = Number(r.credit_total ?? 0);
        // no branch on the ledger: null, so the screen shows its own "All Branches" label in the selected language
        const branchName = r.city_branch_name || r.country_branch_name || null;
        const branchCode = r.city_branch_code || r.country_branch_code || null;

        const reach = accountReach(r.contacts, { mobile: r.customer_mobile, whatsapp: r.customer_whatsapp, email: r.customer_email }, { phone_code: r.phone_code, iso2: r.iso2 });

        return {
          id: r.id,
          code: r.code,
          accountNumber: r.account_number || r.code,
          name: r.name,
          currency: r.currency,
          countryId: r.country_id,
          countryName: r.country_name || "—",
          countryBranchId: r.country_branch_id,
          cityBranchId: r.city_branch_id,
          branchName,
          branchCode,
          accountType: r.account_type ? String(r.account_type).replace(/_/g, " ").toUpperCase() : "GENERAL",
          accountStatus: r.account_status ? String(r.account_status).toUpperCase() : "ACTIVE",
          reach,
          scope: r.scope,
          openingBalance: Number(r.opening_balance ?? 0),
          outstanding: bal,
          finalBalance: Math.abs(bal),
          balanceDirection: bal > 0 ? "DR" : bal < 0 ? "CR" : "—",
          side: bal > 0 ? "debit" : bal < 0 ? "credit" : "zero", // debit balance = receivable
          debitTotal,
          creditTotal,
          lastMovementDate: r.last_movement_date,
          daysOutstanding: r.days_since_movement !== null && r.days_since_movement !== undefined ? Number(r.days_since_movement) : null,
        };
      });
    } else {
      // Fallback: Supabase client query
      const admin = createSupabaseAdminClient() as any;
      let view = admin
        .from("ledger_outstanding_v")
        .select(
          "id, scope, country_id, country_branch_id, city_branch_id, account_id, code, name, currency, opening_balance, current_balance, debit_total, credit_total, last_movement_date, days_since_movement"
        );

      if (q.countryId) view = view.eq("country_id", q.countryId);

      const { data, error } = await view.order("days_since_movement", { ascending: false, nullsFirst: false });
      if (error) throw new Error(error.message);

      rows = (data ?? []).filter((r: any) => recordInSessionScope(session, r)).map((r: any) => {
        const bal = Number(r.current_balance ?? 0);
        return {
          id: r.id,
          code: r.code,
          accountNumber: r.code,
          name: r.name,
          currency: r.currency,
          countryId: r.country_id,
          countryName: "—",
          countryBranchId: r.country_branch_id,
          cityBranchId: r.city_branch_id,
          branchName: "—",
          branchCode: null,
          accountType: "GENERAL",
          accountStatus: "ACTIVE",
          reach: null,
          scope: r.scope,
          openingBalance: Number(r.opening_balance ?? 0),
          outstanding: bal,
          finalBalance: Math.abs(bal),
          balanceDirection: bal > 0 ? "DR" : bal < 0 ? "CR" : "—",
          side: bal > 0 ? "debit" : bal < 0 ? "credit" : "zero",
          debitTotal: Number(r.debit_total ?? 0),
          creditTotal: Number(r.credit_total ?? 0),
          lastMovementDate: r.last_movement_date,
          daysOutstanding: r.days_since_movement !== null && r.days_since_movement !== undefined ? Number(r.days_since_movement) : null,
        };
      });
    }

    if (q.side === "debit") rows = rows.filter((x: any) => x.outstanding > 0);
    else if (q.side === "credit") rows = rows.filter((x: any) => x.outstanding < 0);

    const overdueThreshold = typeof q.overdueDays === "number" ? q.overdueDays : 10;
    if (typeof q.overdueDays === "number") {
      rows = rows.filter((x: any) => (x.daysOutstanding ?? 0) >= q.overdueDays!);
    }

    try {
      rows = await localizeRecordFields<any>(rows, "ledgers", ["name"], lang);
    } catch {
      // keep original names
    }

    // ── one currency at a time ──
    const perCurrency = new Map<string, number>();
    for (const r of rows) perCurrency.set(String(r.currency || "").toUpperCase(), (perCurrency.get(String(r.currency || "").toUpperCase()) ?? 0) + 1);
    const currencies = [...perCurrency.entries()].sort((a, b) => b[1] - a[1]).map(([currency, accounts]) => ({ currency, accounts }));
    const activeCurrency = q.currency ?? currencies[0]?.currency ?? null;
    if (activeCurrency) rows = rows.filter((x: any) => String(x.currency || "").toUpperCase() === activeCurrency);

    const totalReceivable = rows.filter((x: any) => x.outstanding > 0).reduce((s: number, x: any) => s + x.outstanding, 0);
    const totalPayable = rows.filter((x: any) => x.outstanding < 0).reduce((s: number, x: any) => s + Math.abs(x.outstanding), 0);
    const overdueRows = rows.filter((x: any) => (x.daysOutstanding ?? 0) >= overdueThreshold);
    const overdueAmounts = overdueRows.reduce((s: number, x: any) => s + Math.abs(x.outstanding), 0);

    const summary = {
      currency: activeCurrency,
      totalAccounts: rows.length,
      accounts: rows.length,
      totalReceivable,
      totalPayable,
      netOutstanding: totalReceivable - totalPayable,
      clearedEntries: 0,
      remainingEntries: rows.filter((x: any) => x.outstanding !== 0).length,
      overdueAccounts: overdueRows.length,
      overdueAmounts,
      overdue10: rows.filter((x: any) => (x.daysOutstanding ?? 0) > 10).length,
    };

    return apiOk({ rows, summary, currencies, currencyNotice: !q.currency && currencies.length > 1 ? { applied: activeCurrency, available: currencies.map((c) => c.currency) } : null });
  } catch (error) {
    return handleApiError(error);
  }
}
