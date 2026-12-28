import { withLocalPg } from "@/lib/db/local-postgres";
import type { HrScope } from "@/lib/services/hr-api";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { resolveCountryRules, type HrCountryRuleRecord } from "@/lib/hr/country-rule-defaults";

/**
 * HR per-country rules (hr_country_rules, migration 20261302).
 * Every country inside the login's scope is listed; a country without a saved row shows the code defaults
 * (source "default" / "generic"). If the migration is not applied yet, the list still answers with defaults
 * (tableMissing = true) and saving is refused with a clear message.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = any;

export type CountryRuleRow = HrCountryRuleRecord & { country_name: string; country_currency: string | null; updated_at: string | null };

const isMissingTable = (e: unknown) => /hr_country_rules/.test(String((e as Error)?.message ?? "")) && /does not exist|42P01/.test(String((e as Error)?.message ?? "") + String((e as { code?: string })?.code ?? ""));

function countryWhere(sql: Sql, scope: HrScope) {
  return scope.countryIds === null ? sql`TRUE` : sql`co.id = ANY(${scope.countryIds})`;
}

export class HrCountryRulesService {
  async list(scope: HrScope): Promise<{ rows: CountryRuleRow[]; tableMissing: boolean }> {
    const out = await withLocalPg(async (sql: Sql) => {
      const countries = await sql`SELECT co.id, co.name, co.iso2, COALESCE(co.currency_code, co.reporting_currency) AS currency
        FROM public.countries co WHERE co.deleted_at IS NULL AND ${countryWhere(sql, scope)} ORDER BY co.name`;
      let saved: Record<string, unknown>[] = [];
      let tableMissing = false;
      try {
        saved = await sql`SELECT r.* FROM public.hr_country_rules r JOIN public.countries co ON co.id = r.country_id
          WHERE r.deleted_at IS NULL AND ${countryWhere(sql, scope)}`;
      } catch (e) {
        if (!isMissingTable(e)) throw e;
        tableMissing = true;
      }
      const byCountry = new Map(saved.map((r) => [String(r.country_id), r]));
      const rows = (countries ?? []).map((c: Record<string, unknown>) => {
        const row = byCountry.get(String(c.id)) ?? null;
        return {
          ...resolveCountryRules(row, c.iso2 as string, { countryId: c.id as string, countryCurrency: c.currency as string }),
          country_name: String(c.name ?? ""),
          country_currency: (c.currency as string) ?? null,
          updated_at: row ? String(row.updated_at ?? "") : null,
        };
      });
      return { rows: rows as CountryRuleRow[], tableMissing };
    });
    return out ?? { rows: [], tableMissing: false };
  }

  /** Resolved rules for one country (saved row → country default → generic). Safe when the table is missing. */
  async forCountry(countryId: string | null | undefined): Promise<HrCountryRuleRecord> {
    if (!countryId) return resolveCountryRules(null, null);
    const out = await withLocalPg(async (sql: Sql) => {
      const c = (await sql`SELECT id, iso2, COALESCE(currency_code, reporting_currency) AS currency FROM public.countries WHERE id = ${countryId}`)?.[0];
      let row: Record<string, unknown> | null = null;
      try {
        row = (await sql`SELECT * FROM public.hr_country_rules WHERE country_id = ${countryId} AND deleted_at IS NULL LIMIT 1`)?.[0] ?? null;
      } catch (e) {
        if (!isMissingTable(e)) throw e;
      }
      return resolveCountryRules(row, c?.iso2 ?? null, { countryId, countryCurrency: c?.currency ?? null });
    });
    return out ?? resolveCountryRules(null, null, { countryId });
  }

  async upsert(countryId: string, input: Partial<HrCountryRuleRecord>, actorId: string, scope: HrScope) {
    if (scope.countryIds !== null && !scope.countryIds.includes(countryId)) {
      throw new ErpPermissionError("This country is outside your authorized scope.");
    }
    return withLocalPg(async (sql: Sql) => {
      try {
        const rows = await sql`
          INSERT INTO public.hr_country_rules
            (country_id, work_week_days, daily_hours, duty_from, duty_to, annual_leave_days, sick_leave_days, probation_months,
             gratuity_rule, payroll_compliance, currency, kyc_document_types, notes, updated_by)
          VALUES
            (${countryId}, ${input.work_week_days ?? 6}, ${input.daily_hours ?? 8}, ${input.duty_from || null}, ${input.duty_to || null},
             ${input.annual_leave_days ?? 0}, ${input.sick_leave_days ?? 0}, ${input.probation_months ?? 0},
             ${sql.json(input.gratuity_rule ?? {})}, ${input.payroll_compliance ?? []}, ${input.currency || null},
             ${input.kyc_document_types?.length ? input.kyc_document_types : ["passport"]}, ${input.notes || null}, ${actorId})
          ON CONFLICT (country_id) WHERE deleted_at IS NULL DO UPDATE SET
            work_week_days = EXCLUDED.work_week_days, daily_hours = EXCLUDED.daily_hours,
            duty_from = EXCLUDED.duty_from, duty_to = EXCLUDED.duty_to,
            annual_leave_days = EXCLUDED.annual_leave_days, sick_leave_days = EXCLUDED.sick_leave_days,
            probation_months = EXCLUDED.probation_months, gratuity_rule = EXCLUDED.gratuity_rule,
            payroll_compliance = EXCLUDED.payroll_compliance, currency = EXCLUDED.currency,
            kyc_document_types = EXCLUDED.kyc_document_types, notes = EXCLUDED.notes,
            updated_by = EXCLUDED.updated_by, updated_at = now()
          RETURNING id, country_id, updated_at`;
        return rows?.[0] ?? null;
      } catch (e) {
        if (isMissingTable(e)) throw new Error("HR Country Rules table is not installed yet (migration 20261302_hr_country_rules needs owner approval).");
        throw e;
      }
    });
  }
}

export const hrCountryRulesService = new HrCountryRulesService();
