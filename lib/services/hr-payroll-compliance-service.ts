/* eslint-disable @typescript-eslint/no-explicit-any */
import { withLocalPg } from "@/lib/db/local-postgres";
import { sqlScopeCondition } from "@/lib/api/scope-middleware";
import type { HrScope } from "@/lib/services/hr-api";
import { complianceItemsOf, getPayrollCountryRules, rulesFromTableRow, type HrCountryRules, type PayrollComplianceItem } from "@/lib/hr/payroll-country-rules";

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
export async function listPayrollCompliance(scope: HrScope): Promise<PayrollComplianceCountry[]> {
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
        ruleRows = await sql`SELECT to_jsonb(r) AS row FROM public.hr_country_rules r`;
      } catch {
        ruleRows = [];
      }
    }
    return { countries: countries ?? [], ruleRows };
  });
  if (!rows) return [];
  return rows.countries.map((c: any) => {
    const match = rows.ruleRows
      .map((r: any) => r.row as Record<string, unknown>)
      .find((r: Record<string, unknown>) => r.country_id === c.id || String(r.country_code ?? r.iso2 ?? "").toUpperCase() === String(c.iso2 ?? "").toUpperCase());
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
}
