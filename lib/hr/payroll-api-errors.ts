/**
 * Translated, non-crashing API answers for the payroll / tick / compliance routes.
 *   503 PAYROLL_NOT_READY  — hr_payroll_postings / hr_country_rules (or any table) not installed yet (Production migration pending)
 *   409 conflict           — already posted / already reversed / posted by a Payroll Run or salary transfer
 *   400 / 403              — blocked posting (missing account …), bad month, out of scope
 */
import { apiError } from "@/lib/api/response";
import { t, type UiKey } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { PayrollPostingBlocked, type PayrollBlockReason, type PayrollErrorReason } from "@/lib/hr/payroll-tick-model";

const MSG: Record<PayrollBlockReason | PayrollErrorReason, [UiKey, string]> = {
  missing_expense: ["prl.blk_missing_expense" as UiKey, "Salary-expense account not set on the employee"],
  missing_employee: ["prl.blk_missing_employee" as UiKey, "Employee account not set on the employee"],
  same_account: ["prl.blk_same_account" as UiKey, "Expense and employee account are the same"],
  zero_amount: ["prl.blk_zero_amount" as UiKey, "No monthly salary on the employee"],
  already_posted: ["prl.err_already_posted" as UiKey, "This month's salary is already posted for this employee."],
  already_reversed: ["prl.err_already_reversed" as UiKey, "This salary posting is already reversed."],
  posted_elsewhere: ["prl.err_posted_elsewhere" as UiKey, "This month's salary is already posted for this employee (Payroll Run or salary transfer)."],
  invalid_period: ["prl.err_invalid_period" as UiKey, "The month is not valid."],
  not_allowed: ["prl.err_not_allowed" as UiKey, "You are not allowed to post salaries to the Business Roznamcha."],
  not_in_scope: ["prl.err_not_in_scope" as UiKey, "This employee is outside your country / branch."],
  not_ready: ["prl.err_not_ready" as UiKey, "Salary posting is not installed on this database yet. Ask the administrator to run the pending update."],
  reason_required: ["prl.err_reason_required" as UiKey, "A reason is required to reverse a salary posting."],
};

const STATUS: Partial<Record<PayrollBlockReason | PayrollErrorReason, number>> = {
  already_posted: 409,
  already_reversed: 409,
  posted_elsewhere: 409,
  not_allowed: 403,
  not_in_scope: 403,
  not_ready: 503,
};

export function payrollMessage(lang: SupportedLanguage, reason: PayrollBlockReason | PayrollErrorReason): string {
  const [key, fb] = MSG[reason] ?? MSG.not_allowed;
  return t(lang, key, fb);
}

/** Postgres "relation does not exist" / "undefined function" → the database is missing a pending migration. */
export function isMissingRelation(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "42P01" || code === "42883" || code === "42703";
}

/** A translated JSON error for a known payroll failure, or null when the caller should fall back to handleApiError. */
export function payrollErrorResponse(e: unknown, lang: SupportedLanguage) {
  if (e instanceof PayrollPostingBlocked) {
    return apiError(`PAYROLL_${e.reason.toUpperCase()}`, payrollMessage(lang, e.reason), STATUS[e.reason] ?? 400);
  }
  if (isMissingRelation(e)) return apiError("PAYROLL_NOT_READY", payrollMessage(lang, "not_ready"), 503);
  return null;
}

/** Same as payrollErrorResponse, for one employee inside a batch result. */
export function payrollResultError(e: unknown, lang: SupportedLanguage): { reason: string; message: string; status: number } {
  if (e instanceof PayrollPostingBlocked) return { reason: e.reason, message: payrollMessage(lang, e.reason), status: STATUS[e.reason] ?? 400 };
  if (isMissingRelation(e)) return { reason: "not_ready", message: payrollMessage(lang, "not_ready"), status: 503 };
  return { reason: "error", message: e instanceof Error ? e.message : String(e), status: 500 };
}
