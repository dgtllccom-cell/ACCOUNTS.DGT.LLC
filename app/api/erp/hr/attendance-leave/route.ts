/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { guardHr } from "@/lib/services/hr-api";
import { canManageAttendance, loadCountryRuleRows } from "@/lib/hr-attendance/server";
import { resolveCountryRules } from "@/lib/hr-attendance/country-rules-adapter";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Context for the Attendance & Leave page: every in-scope employee with his own duty time / leave days, his country's
 * rules (editable hr_country_rules row → built-in default), the leave types and holidays of the year, and whether the
 * caller may record attendance / approve leave. Scope: Super Admin all countries, Country Admin his country, Branch his branch.
 */
export async function GET(request: NextRequest) {
  try {
    const { session } = await guardHr("read");
    const year = Number(request.nextUrl.searchParams.get("year")) || new Date().getFullYear();
    const scope = sessionSqlScope(session);

    const data = await withLocalPg(async (sql) => {
      // to_jsonb(e): reads A's new duty_from / duty_to / working_days / leave_days (migration 20261299) when present and the
      // older duty_start_time / duty_end_time / weekly_off_day otherwise — no query breaks on either schema.
      const employees = (await sql`
        SELECT e.id, e.employee_code, e.status, e.department, e.designation, e.country_id, e.country_branch_id, e.city_branch_id,
               COALESCE(c.customer_name, c.company_name, e.employee_code) AS name,
               co.name AS country_name, co.iso2 AS country_code, co.currency_code,
               cb.name AS city_branch_name, to_jsonb(e) AS ej
        FROM public.employees e
        LEFT JOIN public.customers c ON c.id = e.person_master_id
        LEFT JOIN public.countries co ON co.id = e.country_id
        LEFT JOIN public.city_branches cb ON cb.id = e.city_branch_id
        WHERE e.deleted_at IS NULL AND ${sqlScopeCondition(sql, scope, "e")}
        ORDER BY name ASC
        LIMIT 2000`) as any[];
      const leaveTypes = (await sql`
        SELECT id, code, name, country_id, is_paid, annual_entitlement_days
        FROM public.hr_leave_types WHERE deleted_at IS NULL AND is_active = true ORDER BY rank_order ASC, name ASC`) as any[];
      const countryIds = [...new Set(employees.map((e) => e.country_id).filter(Boolean))];
      const holidays = countryIds.length || scope.kind === "all"
        ? ((await sql`
            SELECT holiday_date::text AS holiday_date, country_id, city_branch_id, name FROM public.hr_holidays
            WHERE deleted_at IS NULL AND extract(year from holiday_date) = ${year}
              AND (country_id IS NULL OR country_id = ANY(${countryIds}::uuid[]))`) as any[])
        : [];
      const ruleRows = await loadCountryRuleRows(sql);
      return { employees, leaveTypes, holidays, ruleRows };
    });

    const ruleRows = data?.ruleRows ?? {};
    // country names in the viewer's language (same as /api/erp/hr/employees); names / codes / branches stay as entered
    let empRows: any[] = data?.employees ?? [];
    try {
      const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
      empRows = await localizeJoinedNames(empRows, lang, [{ idField: "country_id", nameField: "country_name", table: "countries" }]);
    } catch {
      // keep original names
    }
    const rules: Record<string, ReturnType<typeof resolveCountryRules>> = {};
    const employees = empRows.map((e: any) => {
      const j = e.ej ?? {};
      const code = String(e.country_code ?? "").toUpperCase();
      if (!rules[code]) rules[code] = resolveCountryRules(code, ruleRows, e.currency_code);
      return {
        id: e.id, employee_code: e.employee_code, name: e.name, status: e.status, department: e.department, designation: e.designation,
        country_id: e.country_id, country_branch_id: e.country_branch_id, city_branch_id: e.city_branch_id,
        country_name: e.country_name, country_code: code, city_branch_name: e.city_branch_name,
        duty_from: j.duty_from ?? null, duty_to: j.duty_to ?? null,
        duty_start_time: j.duty_start_time ?? null, duty_end_time: j.duty_end_time ?? null,
        working_days: j.working_days ?? null, weekly_off_day: j.weekly_off_day ?? null, leave_days: j.leave_days ?? null,
      };
    });
    return apiOk({
      year,
      employees,
      leaveTypes: data?.leaveTypes ?? [],
      holidays: data?.holidays ?? [],
      rules,
      canWrite: canManageAttendance(session),
      level: scope.kind === "all" ? "super_admin" : scope.kind === "country" ? "country" : "branch",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
