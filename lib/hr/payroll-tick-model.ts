/**
 * Payroll tick register — pure model (owner decision 28-Dec-2026).
 *
 * One row per employee per month. When the manager ticks a row the salary is posted to the Business Roznamcha:
 *   DR  the company salary-expense account chosen on the employee when the employee was created
 *   CR  the employee's own account
 * Works in every country, each employee in his own salary currency. Currencies are never added together.
 *
 * No database, no window: safe for tests, server routes and the print builders.
 */

export type PayrollTickStatus =
  | "pending" // can be ticked
  | "posted" // ticked here → Roznamcha entry exists
  | "posted_run" // already posted by a Payroll Run for this month
  | "posted_transfer" // already posted by the old per-employee salary transfer for this month
  | "blocked"; // missing account / zero salary

export type PayrollBlockReason = "missing_expense" | "missing_employee" | "zero_amount" | "same_account";

export interface PayrollTickRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string | null;
  department: string | null;
  countryId: string | null;
  countryName: string | null;
  countryCode: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
  branchName: string | null;
  branchCode: string | null;
  period: string;
  amount: number;
  basic: number;
  allowances: number;
  currency: string;
  exchangeRate: number;
  expenseLedgerId: string | null;
  expenseLedgerCode: string | null;
  expenseLedgerName: string | null;
  employeeLedgerId: string | null;
  employeeLedgerCode: string | null;
  employeeLedgerName: string | null;
  status: PayrollTickStatus;
  blockReason: PayrollBlockReason | null;
  postingId: string | null;
  roznamchaEntryId: string | null;
  voucherNo: string | null;
  roznamchaSerial: string | null;
  postedAt: string | null;
  postedByName: string | null;
  joiningDate: string | null;
  dutyFrom: string | null;
  dutyTo: string | null;
}

export interface PostingLine {
  ledgerId: string;
  debit: number;
  credit: number;
  currency: string;
  exchangeRate: number;
  paymentEntryType: "debit" | "credit";
  description: string;
}

export type PayrollErrorReason =
  | "already_posted"
  | "already_reversed"
  | "posted_elsewhere"
  | "invalid_period"
  | "not_allowed"
  | "not_in_scope"
  | "not_ready"
  | "reason_required";

export class PayrollPostingBlocked extends Error {
  constructor(public readonly reason: PayrollBlockReason | PayrollErrorReason, message: string) {
    super(message);
    this.name = "PayrollPostingBlocked";
  }
}

const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

export function isValidPeriod(period: string | null | undefined): period is string {
  return typeof period === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
}

/** Current month as YYYY-MM (UTC). */
export function currentPeriod(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** Last calendar day of the month — the Roznamcha date of a salary entry. */
export function periodEndDate(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

type EmployeeSalaryFields = {
  monthly_salary?: unknown;
  basic_salary?: unknown;
  allowance?: unknown;
  accommodation_allowance?: unknown;
  transport_allowance?: unknown;
  food_allowance?: unknown;
  mobile_allowance?: unknown;
  other_allowance?: unknown;
};

/** The monthly salary of an employee: the Monthly Salary field, else basic + allowances. */
export function salaryOf(e: EmployeeSalaryFields): { amount: number; basic: number; allowances: number } {
  const allowances = r2(
    [e.allowance, e.accommodation_allowance, e.transport_allowance, e.food_allowance, e.mobile_allowance, e.other_allowance].reduce<number>(
      (a, v) => a + (Number(v) || 0),
      0,
    ),
  );
  const monthly = Number(e.monthly_salary) || 0;
  const basic = Number(e.basic_salary) || 0;
  if (monthly > 0) return { amount: r2(monthly), basic: r2(Math.max(0, monthly - allowances)), allowances };
  return { amount: r2(basic + allowances), basic: r2(basic), allowances };
}

/**
 * The two accounts. Developer A adds employees.expense_ledger_id / employee_ledger_id (migration 20261299); until then the
 * existing salary_expense_account_id / employee_payable_account_id hold the same thing. The new columns win when set.
 */
export function employeeLedgersOf(e: Record<string, unknown>): { expenseLedgerId: string | null; employeeLedgerId: string | null } {
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    expenseLedgerId: s(e.expense_ledger_id) ?? s(e.salary_expense_account_id),
    employeeLedgerId: s(e.employee_ledger_id) ?? s(e.employee_payable_account_id),
  };
}

export function blockReasonOf(input: { amount: number; expenseLedgerId: string | null; employeeLedgerId: string | null }): PayrollBlockReason | null {
  if (!input.expenseLedgerId) return "missing_expense";
  if (!input.employeeLedgerId) return "missing_employee";
  if (input.expenseLedgerId === input.employeeLedgerId) return "same_account";
  if (!(Number(input.amount) > 0)) return "zero_amount";
  return null;
}

export const BLOCK_MESSAGES: Record<PayrollBlockReason, string> = {
  missing_expense: "The company salary-expense account is not set on this employee. Set it on the employee profile first.",
  missing_employee: "The employee's own account is not set on this employee. Set it on the employee profile first.",
  same_account: "The salary-expense account and the employee account are the same account. Fix the employee profile first.",
  zero_amount: "This employee has no monthly salary. Enter the salary on the employee profile first.",
};

/** DR expense / CR employee — the only two lines of a salary tick. Throws PayrollPostingBlocked when it cannot post. */
export function buildSalaryPostingLines(input: {
  amount: number;
  currency: string;
  exchangeRate: number;
  expenseLedgerId: string | null;
  employeeLedgerId: string | null;
  employeeName: string;
  period: string;
}): PostingLine[] {
  if (!isValidPeriod(input.period)) throw new PayrollPostingBlocked("invalid_period", "The month is not valid (use YYYY-MM).");
  const reason = blockReasonOf(input);
  if (reason) throw new PayrollPostingBlocked(reason, BLOCK_MESSAGES[reason]);
  const amount = r2(input.amount);
  const rate = Number(input.exchangeRate) > 0 ? Number(input.exchangeRate) : 1;
  const currency = (input.currency || "USD").toUpperCase();
  return [
    {
      ledgerId: input.expenseLedgerId as string,
      debit: amount,
      credit: 0,
      currency,
      exchangeRate: rate,
      paymentEntryType: "debit",
      description: `Salary expense ${input.employeeName} (${input.period})`,
    },
    {
      ledgerId: input.employeeLedgerId as string,
      debit: 0,
      credit: amount,
      currency,
      exchangeRate: rate,
      paymentEntryType: "credit",
      description: `Salary ${input.employeeName} (${input.period})`,
    },
  ];
}

/** Contra of a salary tick: DR employee / CR expense (the existing controlled-reversal pattern; nothing is deleted). */
export function buildSalaryReversalLines(p: {
  amount: number;
  currency: string;
  exchangeRate: number;
  expenseLedgerId: string;
  employeeLedgerId: string;
  employeeName: string;
  period: string;
}): PostingLine[] {
  const amount = r2(p.amount);
  return [
    { ledgerId: p.employeeLedgerId, debit: amount, credit: 0, currency: p.currency, exchangeRate: p.exchangeRate || 1, paymentEntryType: "debit", description: `Reversal — salary ${p.employeeName} (${p.period})` },
    { ledgerId: p.expenseLedgerId, debit: 0, credit: amount, currency: p.currency, exchangeRate: p.exchangeRate || 1, paymentEntryType: "credit", description: `Reversal — salary expense ${p.employeeName} (${p.period})` },
  ];
}

export function linesBalance(lines: PostingLine[]): boolean {
  const dr = lines.reduce((a, l) => a + l.debit, 0);
  const cr = lines.reduce((a, l) => a + l.credit, 0);
  return Math.abs(r2(dr) - r2(cr)) < 0.005 && dr > 0;
}

/** roznamcha_entries.voucher_no is globally unique — one voucher per employee, month and attempt. */
export function salaryVoucherNo(employeeCode: string, period: string, attempt: number, kind: "S" | "R" = "S"): string {
  const code = String(employeeCode || "EMP").replace(/[^A-Za-z0-9-]/g, "").slice(-24) || "EMP";
  return `SAL-${period.replace("-", "")}-${code}-${kind}${attempt}`;
}

/** Totals per currency (never added across currencies). */
export function currencyTotals(rows: Array<Pick<PayrollTickRow, "currency" | "amount">>): Array<{ currency: string; amount: number; count: number }> {
  const m = new Map<string, { currency: string; amount: number; count: number }>();
  for (const r of rows) {
    const c = r.currency || "—";
    const e = m.get(c) ?? { currency: c, amount: 0, count: 0 };
    e.amount = r2(e.amount + (Number(r.amount) || 0));
    e.count += 1;
    m.set(c, e);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

export const isPostedStatus = (s: PayrollTickStatus) => s === "posted" || s === "posted_run" || s === "posted_transfer";

/** Rows the "Tick all visible" button would post: pending rows only. */
export function tickableRows<T extends Pick<PayrollTickRow, "status">>(rows: T[]): T[] {
  return rows.filter((r) => r.status === "pending");
}

export function payrollSummary(rows: PayrollTickRow[]) {
  const posted = rows.filter((r) => isPostedStatus(r.status));
  const pending = rows.filter((r) => r.status === "pending");
  const blocked = rows.filter((r) => r.status === "blocked");
  return {
    employees: rows.length,
    totals: currencyTotals(rows),
    postedCount: posted.length,
    pendingCount: pending.length,
    blockedCount: blocked.length,
    postedTotals: currencyTotals(posted),
    pendingTotals: currencyTotals(pending),
  };
}

/** Roles that may tick: an HR write role AND the Roznamcha post right (the scope is checked per employee on the server). */
export function canPostSalaryTick(input: { isSuperAdmin?: boolean; hrWrite: boolean; roznamchaPost: boolean }): boolean {
  if (input.isSuperAdmin) return true;
  return input.hrWrite && input.roznamchaPost;
}
