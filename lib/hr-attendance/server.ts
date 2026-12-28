/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server helpers for Attendance & Leave: who may record / approve, the editable per-country rules rows, and one employee's
 * duty context (own duty time / working days / leave days + his country's rules + holidays) for server-side calculations.
 */
import type { ErpSession } from "@/lib/auth/session";
import { resolveCountryRules, rulesFromRow, type HrCountryRules } from "@/lib/hr-attendance/country-rules-adapter";
import type { DutyEmployee } from "@/lib/hr-attendance/rules";

const MANAGEMENT_ROLES = ["country_admin", "main_branch_admin", "city_branch_admin"];

/** Same rule as requireOfficeSession(true): Super Admin + country / main-branch / city-branch admins. */
export function canManageAttendance(session: Pick<ErpSession, "isSuperAdmin" | "roles">): boolean {
  return session.isSuperAdmin || (session.roles || []).some((r) => MANAGEMENT_ROLES.includes(r));
}

/** Rows of the editable hr_country_rules table (developer D) keyed by ISO-2 code; {} while the table does not exist. */
export async function loadCountryRuleRows(sql: any): Promise<Record<string, HrCountryRules>> {
  try {
    const exists = ((await sql`SELECT to_regclass('public.hr_country_rules') IS NOT NULL AS ok`) as any[])[0]?.ok;
    if (!exists) return {};
    const rows = (await sql`
      SELECT to_jsonb(r) AS j, co.iso2
      FROM public.hr_country_rules r
      LEFT JOIN public.countries co ON co.id::text = (to_jsonb(r)->>'country_id')`) as any[];
    const out: Record<string, HrCountryRules> = {};
    for (const r of rows) {
      const j = r.j ?? {};
      if (j.deleted_at) continue;
      const code = String(j.country_code ?? r.iso2 ?? "").toUpperCase();
      if (!code) continue;
      out[code] = rulesFromRow({ ...j, country_code: code });
    }
    return out;
  } catch {
    return {};
  }
}

export type DutyContext = { emp: DutyEmployee & { country_id: string | null; city_branch_id: string | null; country_branch_id: string | null }; rules: HrCountryRules; holidays: Set<string> };

/** One employee's duty context for server-side late / leave-day calculation. */
export async function employeeDutyContext(sql: any, employeeId: string, years: number[] = [new Date().getFullYear()]): Promise<DutyContext | null> {
  const row = ((await sql`
    SELECT to_jsonb(e) AS ej, co.iso2, co.currency_code
    FROM public.employees e LEFT JOIN public.countries co ON co.id = e.country_id
    WHERE e.id = ${employeeId}::uuid AND e.deleted_at IS NULL`) as any[])[0];
  if (!row) return null;
  const j = row.ej ?? {};
  const ruleRows = await loadCountryRuleRows(sql);
  const rules = resolveCountryRules(row.iso2, ruleRows, row.currency_code);
  const hol = (await sql`
    SELECT holiday_date::text AS d FROM public.hr_holidays
    WHERE deleted_at IS NULL AND extract(year from holiday_date) = ANY(${years}::int[])
      AND (country_id IS NULL OR country_id = ${j.country_id ?? null}::uuid)
      AND (city_branch_id IS NULL OR city_branch_id = ${j.city_branch_id ?? null}::uuid)`) as any[];
  return {
    emp: {
      duty_from: j.duty_from ?? null, duty_to: j.duty_to ?? null, duty_start_time: j.duty_start_time ?? null, duty_end_time: j.duty_end_time ?? null,
      working_days: j.working_days ?? null, weekly_off_day: j.weekly_off_day ?? null, leave_days: j.leave_days ?? null,
      country_id: j.country_id ?? null, city_branch_id: j.city_branch_id ?? null, country_branch_id: j.country_branch_id ?? null,
    },
    rules,
    holidays: new Set(hol.map((h) => String(h.d).slice(0, 10))),
  };
}
