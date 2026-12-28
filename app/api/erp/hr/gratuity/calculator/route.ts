import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { apiOk, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { withLocalPg } from "@/lib/db/local-postgres";
import { hrCountryRulesService } from "@/lib/services/hr-country-rules-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/erp/hr/gratuity/calculator
 * Inputs for the display-only gratuity calculator: the employees in the login's scope (join date, basic / gross
 * salary, payroll currency, country) and the resolved HR rules of each of their countries. Nothing is written.
 */
export async function GET(request: NextRequest) {
  try {
    const { session, scope } = await guardHr("read");
    const employees = await withLocalPg(async (sql) => sql`
      SELECT e.id, e.employee_code, COALESCE(c.customer_name, c.company_name, e.employee_code) AS name,
             e.designation, e.status, e.joining_date, e.basic_salary, e.monthly_salary,
             COALESCE(public.hr_resolve_currency(e.country_id, e.country_branch_id, e.city_branch_id), e.salary_currency, co.currency_code) AS currency,
             e.country_id, co.name AS country_name, co.iso2 AS country_code,
             COALESCE(cb.name, mb.name) AS branch_name
      FROM public.employees e
      LEFT JOIN public.customers c ON c.id = e.person_master_id
      LEFT JOIN public.countries co ON co.id = e.country_id
      LEFT JOIN public.city_branches cb ON cb.id = e.city_branch_id
      LEFT JOIN public.country_branches mb ON mb.id = e.country_branch_id
      WHERE e.deleted_at IS NULL AND ${sqlScopeCondition(sql, sessionSqlScope(session), "e")}
      ORDER BY name ASC
      LIMIT 2000`);
    const { rows: rules, tableMissing } = await hrCountryRulesService.list(scope);
    // country names in the viewer's language (data values such as codes, salaries and dates stay as stored)
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let emps: any[] = employees ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ruleRows: any[] = rules;
    try {
      emps = await localizeJoinedNames(emps, lang, [{ idField: "country_id", nameField: "country_name", table: "countries" }]);
      ruleRows = await localizeJoinedNames(ruleRows, lang, [{ idField: "country_id", nameField: "country_name", table: "countries" }]);
    } catch {
      // keep original names
    }
    return apiOk({ employees: emps, rules: ruleRows, tableMissing });
  } catch (error) {
    return handleApiError(error);
  }
}
