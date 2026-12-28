/**
 * The per-country employee "core" fields added by migration 20261299_hr_employee_core.sql
 * (working_days, annual_leave_days, sick_leave_days).
 *
 * Writes are done as a separate UPDATE after the existing employee INSERT / UPDATE, and only when the columns
 * exist — so the employee routes keep working on a database where the migration has not been applied yet
 * (e.g. Production before the owner approves it). Server only.
 */
import { parseWorkWeekDays, workingDaysToText } from "./country-rules-defaults";

export type EmployeeCoreInput = {
  workingDays?: unknown;
  annualLeaveDays?: unknown;
  sickLeaveDays?: unknown;
};

export type EmployeeCoreValues = {
  workingDays: string | null;
  annualLeaveDays: number | null;
  sickLeaveDays: number | null;
};

const leave = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 366) return null;
  return Math.round(n * 100) / 100;
};

/** Normalise the request body values (pure — unit tested). null = "not supplied, keep what is stored". */
export function normalizeEmployeeCore(body: EmployeeCoreInput): EmployeeCoreValues {
  const days = parseWorkWeekDays(body.workingDays);
  return {
    workingDays: days ? workingDaysToText(days) : null,
    annualLeaveDays: leave(body.annualLeaveDays),
    sickLeaveDays: leave(body.sickLeaveDays),
  };
}

let columnsReady: boolean | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function employeeCoreColumnsReady(sql: any): Promise<boolean> {
  if (columnsReady) return true;
  const rows = await sql`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'employees'
      AND column_name IN ('working_days', 'annual_leave_days', 'sick_leave_days')
  `;
  const ready = Number(rows?.[0]?.n ?? 0) === 3;
  // cache only the positive answer: the migration can be applied while the server runs
  if (ready) columnsReady = true;
  return ready;
}

/** Save the core fields on one employee (partial: a null value keeps the stored one). Returns false when the columns are missing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function saveEmployeeCore(sql: any, employeeId: string, body: EmployeeCoreInput): Promise<boolean> {
  const v = normalizeEmployeeCore(body);
  if (v.workingDays === null && v.annualLeaveDays === null && v.sickLeaveDays === null) return true;
  if (!(await employeeCoreColumnsReady(sql))) return false;
  await sql`
    UPDATE public.employees SET
      working_days = COALESCE(${v.workingDays}, working_days),
      annual_leave_days = COALESCE(${v.annualLeaveDays}::numeric, annual_leave_days),
      sick_leave_days = COALESCE(${v.sickLeaveDays}::numeric, sick_leave_days)
    WHERE id = ${employeeId}::uuid AND deleted_at IS NULL
  `;
  return true;
}
