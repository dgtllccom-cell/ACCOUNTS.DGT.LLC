/* eslint-disable @typescript-eslint/no-explicit-any */
import { withLocalPg } from "@/lib/db/local-postgres";
import { sqlScopeCondition } from "@/lib/api/scope-middleware";
import type { HrScope } from "@/lib/services/hr-api";
import { postHrRoznamchaEntry } from "@/lib/services/hr-payroll-posting";
import {
  BLOCK_MESSAGES,
  PayrollPostingBlocked,
  blockReasonOf,
  buildSalaryPostingLines,
  buildSalaryReversalLines,
  employeeLedgersOf,
  isValidPeriod,
  periodEndDate,
  salaryOf,
  salaryVoucherNo,
  type PayrollTickRow,
  type PayrollTickStatus,
} from "@/lib/hr/payroll-tick-model";

/**
 * Payroll tick register (owner decision 28-Dec-2026): one row per employee per month, tick → Business Roznamcha.
 *
 * Posting goes through the EXISTING post_roznamcha_entry RPC (postHrRoznamchaEntry — the same call, serial allocation and
 * line shape the Payroll Run accrual uses). Idempotency, twice over:
 *   1. hr_payroll_postings has a unique (employee_id, period) index for the live ('posted') row, taken inside the same
 *      transaction as the Roznamcha entry, behind an advisory lock;
 *   2. the Roznamcha entry is stamped source_module='hr_payroll' / source_transaction_type='salary_tick' /
 *      source_transaction_id = posting id — the shared roznamcha_entries_source_unique_idx every module relies on.
 * A month already posted by a Payroll Run, or by the old per-employee salary transfer, cannot be ticked again.
 * Un-tick = a controlled contra entry (DR employee / CR expense); nothing is deleted.
 * Scope is repeated in every WHERE (withLocalPg bypasses RLS).
 */

type Sql = any;

const SOURCE_MODULE = "hr_payroll";

function empScope(sql: Sql, scope: HrScope) {
  return sqlScopeCondition(sql, scope.sqlScope, "e");
}

async function hasPostingsTable(sql: Sql): Promise<boolean> {
  const r = await sql`SELECT to_regclass('public.hr_payroll_postings') IS NOT NULL AS ok`;
  return Boolean(r?.[0]?.ok);
}

async function usdRate(sql: Sql, currency: string, countryId: string | null): Promise<number> {
  if (!currency || currency === "USD") return 1;
  const rr = countryId
    ? await sql`SELECT selling_rate FROM public.daily_usd_rates WHERE deleted_at IS NULL AND country_id = ${countryId} ORDER BY rate_date DESC LIMIT 1`
    : [];
  const any = rr?.length ? rr : await sql`SELECT selling_rate FROM public.daily_usd_rates WHERE deleted_at IS NULL ORDER BY rate_date DESC LIMIT 1`;
  return Number(any?.[0]?.selling_rate || 0) || 1;
}

function mapRow(r: any, period: string): PayrollTickRow {
  const emp = (r.emp ?? {}) as Record<string, unknown>;
  const sal = salaryOf(emp as any);
  const ledgers = employeeLedgersOf(emp);
  const block = blockReasonOf({ amount: sal.amount, ...ledgers });
  let status: PayrollTickStatus;
  if (r.posting_id) status = "posted";
  else if (r.run_posted) status = "posted_run";
  else if (r.transfer_posted) status = "posted_transfer";
  else status = block ? "blocked" : "pending";
  const s = (v: unknown) => (v == null || v === "" ? null : String(v));
  return {
    employeeId: String(emp.id),
    employeeCode: String(emp.employee_code ?? ""),
    employeeName: String(r.employee_name ?? emp.employee_code ?? ""),
    designation: s(emp.designation),
    department: s(r.department_name ?? emp.department),
    countryId: s(emp.country_id),
    countryName: s(r.country_name),
    countryCode: s(r.country_code),
    countryBranchId: s(emp.country_branch_id),
    cityBranchId: s(emp.city_branch_id),
    branchName: s(r.branch_name),
    branchCode: s(r.branch_code),
    period,
    amount: r.posting_id ? Number(r.posting_amount) : sal.amount,
    basic: sal.basic,
    allowances: sal.allowances,
    currency: String((r.posting_id ? r.posting_currency : null) || emp.salary_currency || r.resolved_currency || "USD").toUpperCase(),
    exchangeRate: Number(r.posting_rate) || 1,
    expenseLedgerId: ledgers.expenseLedgerId,
    expenseLedgerCode: s(r.exp_code),
    expenseLedgerName: s(r.exp_name),
    employeeLedgerId: ledgers.employeeLedgerId,
    employeeLedgerCode: s(r.emp_ledger_code),
    employeeLedgerName: s(r.emp_ledger_name),
    status,
    blockReason: status === "blocked" ? block : null,
    postingId: s(r.posting_id),
    roznamchaEntryId: s(r.roznamcha_entry_id),
    voucherNo: s(r.voucher_no),
    roznamchaSerial: s(r.roz_serial),
    postedAt: r.posted_at ? new Date(r.posted_at).toISOString() : null,
    postedByName: s(r.posted_by_name),
    joiningDate: emp.joining_date ? String(emp.joining_date).slice(0, 10) : null,
    dutyFrom: s(emp.duty_start_time),
    dutyTo: s(emp.duty_end_time),
  };
}

export class HrPayrollTickService {
  /** Employees due for the month, in the caller's scope, with their posting state. */
  async list(scope: HrScope, period: string, opts: { countryId?: string | null } = {}): Promise<{ rows: PayrollTickRow[]; postingsReady: boolean }> {
    if (!isValidPeriod(period)) throw new PayrollPostingBlocked("invalid_period", "The month is not valid (use YYYY-MM).");
    const monthEnd = periodEndDate(period);
    const out = await withLocalPg(async (sql) => {
      const ready = await hasPostingsTable(sql);
      const postingJoin = ready
        ? sql`LEFT JOIN LATERAL (
            SELECT p.id, p.amount, p.currency, p.exchange_rate, p.roznamcha_entry_id, p.voucher_no, p.posted_at, p.posted_by
            FROM public.hr_payroll_postings p WHERE p.employee_id = e.id AND p.period = ${period} AND p.status = 'posted' LIMIT 1) pp ON TRUE`
        : sql`LEFT JOIN LATERAL (SELECT NULL::uuid id, NULL::numeric amount, NULL::text currency, NULL::numeric exchange_rate,
            NULL::uuid roznamcha_entry_id, NULL::text voucher_no, NULL::timestamptz posted_at, NULL::uuid posted_by) pp ON TRUE`;
      const countryFilter = opts.countryId ? sql`AND e.country_id = ${opts.countryId}` : sql``;
      return {
        ready,
        rows: await sql`
          SELECT to_jsonb(e) AS emp,
                 COALESCE(cu.customer_name, cu.company_name, e.employee_code) AS employee_name,
                 co.name AS country_name, co.iso2 AS country_code,
                 COALESCE(cb2.name, cb.name) AS branch_name, COALESCE(cb2.code, cb.code) AS branch_code,
                 COALESCE(cb2.local_currency, cb.local_currency, co.currency_code) AS resolved_currency,
                 lx.code AS exp_code, lx.name AS exp_name, le.code AS emp_ledger_code, le.name AS emp_ledger_name,
                 pp.id AS posting_id, pp.amount AS posting_amount, pp.currency AS posting_currency, pp.exchange_rate AS posting_rate,
                 pp.roznamcha_entry_id, pp.voucher_no, pp.posted_at,
                 COALESCE(re.super_admin_serial_number, re.country_transaction_serial_number, re.branch_transaction_serial_number) AS roz_serial,
                 pr.full_name AS posted_by_name,
                 EXISTS (SELECT 1 FROM public.hr_payroll_run_lines l JOIN public.hr_payroll_runs r ON r.id = l.run_id
                         WHERE l.employee_id = e.id AND r.period_month = ${period} AND r.deleted_at IS NULL
                           AND r.status IN ('posted','paid') AND l.status IN ('posted','paid')) AS run_posted,
                 EXISTS (SELECT 1 FROM public.employee_salaries_due d
                         WHERE d.employee_id = e.id AND d.salary_month = ${period} AND d.deleted_at IS NULL
                           AND d.journal_entry_id IS NOT NULL AND lower(coalesce(d.status,'')) IN ('paid','transferred')) AS transfer_posted
          FROM public.employees e
          LEFT JOIN public.customers cu ON cu.id = e.person_master_id
          LEFT JOIN public.countries co ON co.id = e.country_id
          LEFT JOIN public.country_branches cb ON cb.id = e.country_branch_id
          LEFT JOIN public.city_branches cb2 ON cb2.id = e.city_branch_id
          LEFT JOIN public.ledgers lx ON lx.id = COALESCE(NULLIF(to_jsonb(e)->>'expense_ledger_id','')::uuid, e.salary_expense_account_id)
          LEFT JOIN public.ledgers le ON le.id = COALESCE(NULLIF(to_jsonb(e)->>'employee_ledger_id','')::uuid, e.employee_payable_account_id)
          ${postingJoin}
          LEFT JOIN public.roznamcha_entries re ON re.id = pp.roznamcha_entry_id
          LEFT JOIN public.profiles pr ON pr.id = pp.posted_by
          WHERE e.deleted_at IS NULL
            AND (lower(coalesce(e.status,'')) = 'active' OR pp.id IS NOT NULL)
            AND (e.joining_date IS NULL OR e.joining_date <= ${monthEnd})
            AND ${empScope(sql, scope)} ${countryFilter}
          ORDER BY co.name NULLS LAST, branch_name NULLS LAST, employee_name`,
      };
    });
    return { rows: (out?.rows ?? []).map((r: any) => mapRow(r, period)), postingsReady: Boolean(out?.ready) };
  }

  /** false while migration 20261300 (hr_payroll_postings) is not installed on this database. */
  async isReady(): Promise<boolean> {
    const r = await withLocalPg(async (sql) => hasPostingsTable(sql));
    return Boolean(r);
  }

  /** Tick one employee for one month. Idempotent: a second tick returns alreadyPosted and writes nothing. */
  async post(employeeId: string, period: string, actorId: string, scope: HrScope) {
    if (!isValidPeriod(period)) throw new PayrollPostingBlocked("invalid_period", "The month is not valid (use YYYY-MM).");
    const res = await withLocalPg(async (sql) => {
      if (!(await hasPostingsTable(sql))) {
        throw new PayrollPostingBlocked("not_ready", "Salary posting is not set up on this database yet (migration 20261300 pending).");
      }
      await sql`BEGIN`;
      try {
        await sql`SELECT pg_advisory_xact_lock(hashtext(${`hr_salary_tick:${employeeId}:${period}`}))`;
        const emp = (await sql`
          SELECT to_jsonb(e) AS emp, COALESCE(cu.customer_name, cu.company_name, e.employee_code) AS employee_name,
                 COALESCE(cb2.local_currency, cb.local_currency, co.currency_code) AS resolved_currency
          FROM public.employees e
          LEFT JOIN public.customers cu ON cu.id = e.person_master_id
          LEFT JOIN public.countries co ON co.id = e.country_id
          LEFT JOIN public.country_branches cb ON cb.id = e.country_branch_id
          LEFT JOIN public.city_branches cb2 ON cb2.id = e.city_branch_id
          WHERE e.id = ${employeeId} AND e.deleted_at IS NULL AND ${empScope(sql, scope)}`)?.[0];
        if (!emp) throw new PayrollPostingBlocked("not_in_scope", "Employee not found in your scope.");

        const existing = (await sql`SELECT id, roznamcha_entry_id, voucher_no FROM public.hr_payroll_postings
          WHERE employee_id = ${employeeId} AND period = ${period} AND status = 'posted' LIMIT 1`)?.[0];
        if (existing) {
          await sql`ROLLBACK`;
          return { alreadyPosted: true, postingId: existing.id, roznamchaEntryId: existing.roznamcha_entry_id, voucherNo: existing.voucher_no };
        }
        const elsewhere = (await sql`
          SELECT EXISTS (SELECT 1 FROM public.hr_payroll_run_lines l JOIN public.hr_payroll_runs r ON r.id = l.run_id
                   WHERE l.employee_id = ${employeeId} AND r.period_month = ${period} AND r.deleted_at IS NULL
                     AND r.status IN ('posted','paid') AND l.status IN ('posted','paid')) AS run_posted,
                 EXISTS (SELECT 1 FROM public.employee_salaries_due d WHERE d.employee_id = ${employeeId} AND d.salary_month = ${period}
                   AND d.deleted_at IS NULL AND d.journal_entry_id IS NOT NULL AND lower(coalesce(d.status,'')) IN ('paid','transferred')) AS transfer_posted`)?.[0];
        if (elsewhere?.run_posted || elsewhere?.transfer_posted) {
          throw new PayrollPostingBlocked("posted_elsewhere", "This month's salary is already posted for this employee (Payroll Run or salary transfer).");
        }

        const e = emp.emp as Record<string, any>;
        const sal = salaryOf(e);
        const ledgers = employeeLedgersOf(e);
        const currency = String(e.salary_currency || emp.resolved_currency || "USD").toUpperCase();
        const rate = await usdRate(sql, currency, e.country_id ?? null);
        const lines = buildSalaryPostingLines({ amount: sal.amount, currency, exchangeRate: rate, ...ledgers, employeeName: emp.employee_name, period });

        const attempt = Number((await sql`SELECT COALESCE(max(attempt),0)::int + 1 AS n FROM public.hr_payroll_postings
          WHERE employee_id = ${employeeId} AND period = ${period}`)?.[0]?.n ?? 1);
        const voucherNo = salaryVoucherNo(e.employee_code, period, attempt);
        const posting = (await sql`
          INSERT INTO public.hr_payroll_postings
            (employee_id, period, attempt, country_id, country_branch_id, city_branch_id, amount, currency, exchange_rate,
             expense_ledger_id, employee_ledger_id, voucher_no, status, posted_by)
          VALUES (${employeeId}, ${period}, ${attempt}, ${e.country_id ?? null}, ${e.country_branch_id ?? null}, ${e.city_branch_id ?? null},
             ${sal.amount}, ${currency}, ${rate}, ${ledgers.expenseLedgerId}, ${ledgers.employeeLedgerId}, ${voucherNo}, 'posted', ${actorId})
          RETURNING id`)?.[0];

        const entryId = await postHrRoznamchaEntry(sql, {
          type: e.country_branch_id ? "branch" : "country",
          countryId: e.country_id ?? null,
          countryBranchId: e.country_branch_id ?? null,
          entryDate: periodEndDate(period),
          journalNo: "JO-PAYROLL-SALARY",
          voucherNo,
          referenceNo: `Salary ${period} ${e.employee_code}`,
          narration: `Salary ${emp.employee_name} — ${period}`,
          lines,
        });
        if (!entryId) throw new Error("The Roznamcha entry was not created.");
        await sql`UPDATE public.roznamcha_entries SET source_module = ${SOURCE_MODULE}, source_transaction_type = 'salary_tick',
            source_transaction_id = ${posting.id}, source_reference_no = ${voucherNo}, updated_at = now()
          WHERE id = ${entryId}`;
        await sql`UPDATE public.hr_payroll_postings SET roznamcha_entry_id = ${entryId}, updated_at = now() WHERE id = ${posting.id}`;
        await sql`COMMIT`;
        return { posted: true, postingId: posting.id as string, roznamchaEntryId: entryId, voucherNo, amount: sal.amount, currency };
      } catch (err) {
        await sql`ROLLBACK`.catch(() => undefined);
        if ((err as any)?.code === "23505" && String((err as any)?.constraint_name ?? "").startsWith("hr_payroll_postings_")) {
          // a parallel tick won the unique index — report it as already posted, never post twice
          return { alreadyPosted: true };
        }
        throw err;
      }
    });
    if (!res) throw new Error("Database is not configured.");
    return res;
  }

  /** Un-tick: controlled contra entry (DR employee / CR expense). The posting row becomes 'reversed'; nothing is deleted. */
  async reverse(postingId: string, reason: string, actorId: string, scope: HrScope) {
    if (!reason || reason.trim().length < 3) throw new PayrollPostingBlocked("reason_required", "A reason is required to reverse a salary posting.");
    const res = await withLocalPg(async (sql) => {
      if (!(await hasPostingsTable(sql))) {
        throw new PayrollPostingBlocked("not_ready", "Salary posting is not set up on this database yet (migration 20261300 pending).");
      }
      await sql`BEGIN`;
      try {
        const p = (await sql`
          SELECT p.*, e.employee_code, COALESCE(cu.customer_name, cu.company_name, e.employee_code) AS employee_name
          FROM public.hr_payroll_postings p
          JOIN public.employees e ON e.id = p.employee_id
          LEFT JOIN public.customers cu ON cu.id = e.person_master_id
          WHERE p.id = ${postingId} AND ${empScope(sql, scope)}
          FOR UPDATE OF p`)?.[0];
        if (!p) throw new PayrollPostingBlocked("not_in_scope", "Salary posting not found in your scope.");
        if (p.status !== "posted") {
          await sql`ROLLBACK`;
          return { alreadyReversed: true };
        }
        const lines = buildSalaryReversalLines({
          amount: Number(p.amount), currency: p.currency, exchangeRate: Number(p.exchange_rate) || 1,
          expenseLedgerId: p.expense_ledger_id, employeeLedgerId: p.employee_ledger_id, employeeName: p.employee_name, period: p.period,
        });
        const voucherNo = salaryVoucherNo(p.employee_code, p.period, Number(p.attempt), "R");
        const entryId = await postHrRoznamchaEntry(sql, {
          type: p.country_branch_id ? "branch" : "country",
          countryId: p.country_id, countryBranchId: p.country_branch_id,
          entryDate: new Date().toISOString().slice(0, 10),
          journalNo: "JO-PAYROLL-REVERSAL", voucherNo,
          referenceNo: `Salary ${p.period} ${p.employee_code} reversal`,
          narration: `Reversal of salary ${p.employee_name} — ${p.period}: ${reason.trim()}`,
          lines,
        });
        if (entryId) {
          await sql`UPDATE public.roznamcha_entries SET source_module = ${SOURCE_MODULE}, source_transaction_type = 'salary_tick_reversal',
              source_transaction_id = ${p.id}, source_reference_no = ${voucherNo}, updated_at = now() WHERE id = ${entryId}`;
        }
        await sql`UPDATE public.hr_payroll_postings SET status = 'reversed', reversal_roznamcha_entry_id = ${entryId},
            reversal_reason = ${reason.trim()}, reversed_by = ${actorId}, reversed_at = now(), updated_at = now() WHERE id = ${p.id}`;
        await sql`COMMIT`;
        return { reversed: true, reversalEntryId: entryId };
      } catch (err) {
        await sql`ROLLBACK`.catch(() => undefined);
        throw err;
      }
    });
    if (!res) throw new Error("Database is not configured.");
    return res;
  }
}

export const hrPayrollTickService = new HrPayrollTickService();
export { BLOCK_MESSAGES };
