/* eslint-disable @typescript-eslint/no-explicit-any */
import { withLocalPg } from "@/lib/db/local-postgres";
import { sqlScopeCondition } from "@/lib/api/scope-middleware";
import type { HrScope } from "@/lib/services/hr-api";
import { complianceItemsOf, getPayrollCountryRules, rulesFromTableRow, type HrCountryRules, type PayrollComplianceItem } from "@/lib/hr/payroll-country-rules";

export interface PayrollComplianceResult {
  countries: PayrollComplianceCountry[];
  /** false while migration 20261302 (hr_country_rules) is not installed — built-in starting values are shown */
  rulesTableReady: boolean;
}

export interface PayrollComplianceCountry {
  countryId: string;
  countryName: string;
  countryCode: string;
  employees: number;
  rules: HrCountryRules;
  items: PayrollComplianceItem[];
  /** true when the rules came from the hr_country_rules table, false = built-in starting values */
  configured: boolean;
}

/** One entry per country that has employees in the caller's scope (read only). */
export async function listPayrollCompliance(scope: HrScope): Promise<PayrollComplianceResult> {
  const rows = await withLocalPg(async (sql) => {
    const hasRules = Boolean((await sql`SELECT to_regclass('public.hr_country_rules') IS NOT NULL AS ok`)?.[0]?.ok);
    const countries = await sql`
      SELECT co.id, co.name, co.iso2, co.currency_code, count(e.id)::int AS employees
      FROM public.employees e JOIN public.countries co ON co.id = e.country_id
      WHERE e.deleted_at IS NULL AND lower(coalesce(e.status,'')) = 'active' AND ${sqlScopeCondition(sql, scope.sqlScope, "e")}
      GROUP BY co.id, co.name, co.iso2, co.currency_code ORDER BY co.name`;
    let ruleRows: any[] = [];
    if (hasRules && countries?.length) {
      try {
        // D's table (migration 20261302): one live row per country, joined on country_id (countryCode = countries.iso2)
        ruleRows = await sql`
          SELECT DISTINCT ON (r.country_id) r.country_id, to_jsonb(r) AS row
          FROM public.hr_country_rules r
          WHERE r.deleted_at IS NULL AND r.country_id = ANY(${countries.map((c: any) => c.id)}::uuid[])
          ORDER BY r.country_id, r.updated_at DESC NULLS LAST`;
      } catch {
        ruleRows = [];
      }
    }
    return { countries: countries ?? [], ruleRows, hasRules };
  });
  if (!rows) return { countries: [], rulesTableReady: false };
  const byCountry = new Map<string, Record<string, unknown>>(rows.ruleRows.map((r: any) => [String(r.country_id), r.row as Record<string, unknown>]));
  const list = rows.countries.map((c: any) => {
    const match = byCountry.get(String(c.id)) ?? null;
    const rules = getPayrollCountryRules(String(c.iso2 ?? ""), c.currency_code, rulesFromTableRow(match));
    return {
      countryId: c.id,
      countryName: c.name,
      countryCode: String(c.iso2 ?? "").toUpperCase(),
      employees: Number(c.employees) || 0,
      rules,
      items: complianceItemsOf(rules),
      configured: Boolean(match),
    };
  });
  return { countries: list, rulesTableReady: rows.hasRules };
}
