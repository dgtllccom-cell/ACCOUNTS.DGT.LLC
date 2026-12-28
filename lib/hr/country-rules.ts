/**
 * Per-country HR rules — SERVER read helper (developer A owns this helper; developer D owns the
 * `hr_country_rules` table, its migration and its admin page).
 *
 *   const rules = await getHrCountryRules(countryIdOrIso2);
 *
 * Reads `public.hr_country_rules` when the table exists (any column naming the contract in
 * country-rules-defaults.ts understands: country_id / country_code, work_week_days, daily_hours, duty_from,
 * duty_to, annual_leave_days, sick_leave_days, probation_months, gratuity_rule (json), payroll_compliance,
 * currency) and otherwise — or for a country without a row — falls back to the defaults in
 * `lib/hr/country-rules-defaults.ts` (the ONE place defaults live). Read-only: never writes.
 *
 * Server only (uses the direct Postgres connection). Client screens use
 * GET /api/erp/hr/country-rules/resolve?countryId=… instead.
 */
import { withLocalPg } from "@/lib/db/local-postgres";
import {
  defaultHrCountryRules,
  normalizeCountryCode,
  resolveHrCountryRules,
  type HrCountryRules,
} from "./country-rules-defaults";

export * from "./country-rules-defaults";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;

/** Pick the row that belongs to this country out of the (small, ≤ 236 rows) rules table. Pure — unit tested. */
export function pickCountryRulesRow(rows: Row[], countryId: string | null, iso2: string): Row | null {
  const live = rows.filter((r) => !r.deleted_at && r.is_active !== false);
  const byId = countryId ? live.find((r) => String(r.country_id ?? "") === countryId) : undefined;
  if (byId) return byId;
  if (!iso2) return null;
  return live.find((r) => normalizeCountryCode(String(r.country_code ?? r.iso2 ?? "")) === iso2) ?? null;
}

/**
 * Rules for one country, by `countries.id` (uuid) or ISO code ("AE", "PAK", "UAE" …).
 * Never throws for a missing table / row / DB connection — it returns the safe default instead.
 */
export async function getHrCountryRules(countryIdOrCode: string | null | undefined): Promise<HrCountryRules> {
  const input = String(countryIdOrCode ?? "").trim();
  const isId = UUID_RE.test(input);
  try {
    const found = await withLocalPg(async (sql) => {
      let countryId: string | null = isId ? input : null;
      let iso2 = isId ? "" : normalizeCountryCode(input);
      let currency: string | null = null;
      const [country] = isId
        ? await sql`SELECT id, iso2, currency_code FROM public.countries WHERE id = ${input}::uuid LIMIT 1`
        : iso2
          ? await sql`SELECT id, iso2, currency_code FROM public.countries WHERE upper(iso2) = ${iso2} AND deleted_at IS NULL LIMIT 1`
          : [];
      if (country) {
        countryId = String(country.id);
        iso2 = normalizeCountryCode(String(country.iso2 ?? "")) || iso2;
        currency = country.currency_code ? String(country.currency_code) : null;
      }
      const [reg] = await sql`SELECT to_regclass('public.hr_country_rules') IS NOT NULL AS ok`;
      let row: Row | null = null;
      if (reg?.ok) {
        const rows = await sql`SELECT to_jsonb(r) AS j FROM public.hr_country_rules r`;
        row = pickCountryRulesRow(rows.map((r) => (r as { j: Row }).j), countryId, iso2);
      }
      return resolveHrCountryRules(iso2, currency, row);
    });
    return found ?? defaultHrCountryRules(isId ? "" : input);
  } catch (error) {
    console.warn("[hr-country-rules] falling back to defaults:", error instanceof Error ? error.message : error);
    return defaultHrCountryRules(isId ? "" : input);
  }
}
