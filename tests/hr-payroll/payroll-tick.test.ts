/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PayrollPostingBlocked,
  blockReasonOf,
  buildSalaryPostingLines,
  buildSalaryReversalLines,
  canPostSalaryTick,
  currencyTotals,
  employeeLedgersOf,
  linesBalance,
  payrollSummary,
  periodEndDate,
  salaryOf,
  salaryVoucherNo,
  tickableRows,
  type PayrollTickRow,
} from "@/lib/hr/payroll-tick-model";

/* ------------------------------------------------------------------ fake postgres tagged template */
type Frag = { __frag: true; text: string; vals: unknown[]; then: (res: (v: any) => void, rej: (e: any) => void) => void; catch: (f: (e: any) => void) => Promise<unknown> };
let handler: (text: string, vals: unknown[]) => any = () => [];
const log: Array<{ text: string; vals: unknown[] }> = [];
function frag(text: string, vals: unknown[]): Frag {
  return {
    __frag: true, text, vals,
    then(res, rej) {
      try {
        log.push({ text, vals });
        Promise.resolve(handler(text, vals)).then(res, rej);
      } catch (e) { rej(e); }
    },
    catch(f) { return new Promise((res, rej) => this.then(res, rej)).catch(f); },
  };
}
const fakeSql: any = (strings: TemplateStringsArray | string[], ...vals: unknown[]) => {
  let text = "";
  const out: unknown[] = [];
  strings.forEach((s, i) => {
    text += s;
    if (i < vals.length) {
      const v: any = vals[i];
      if (v && v.__frag) { text += v.text; out.push(...v.vals); }
      else { text += `$${out.length + 1}`; out.push(v); }
    }
  });
  return frag(text.replace(/\s+/g, " "), out);
};
fakeSql.json = (v: unknown) => ({ __json: v });
fakeSql.unsafe = (s: string) => frag(s, []);

vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: async (fn: any) => fn(fakeSql) }));

const { hrPayrollTickService } = await import("@/lib/services/hr-payroll-tick-service");

const ALL = { countryIds: null, cityBranchIds: null, countryBranchIds: null, branchCityIds: null, sqlScope: { kind: "all" } } as any;
const COUNTRY = { countryIds: ["c-ae"], cityBranchIds: null, countryBranchIds: null, branchCityIds: null, sqlScope: { kind: "country", ids: ["c-ae"] } } as any;
const BRANCH = { countryIds: ["c-ae"], cityBranchIds: ["cb-1"], countryBranchIds: null, branchCityIds: ["cb-1"], sqlScope: { kind: "cityBranch", ids: ["cb-1"] } } as any;

const EMP = {
  id: "11111111-1111-1111-1111-111111111111", employee_code: "EMP-09", country_id: "c-ae", country_branch_id: "mb-1", city_branch_id: null,
  monthly_salary: "2400.0000", basic_salary: "2400.0000", salary_currency: "AED", status: "Active",
  salary_expense_account_id: "led-exp", employee_payable_account_id: "led-emp",
};

beforeEach(() => { log.length = 0; handler = () => []; });

describe("payroll tick model", () => {
  it("builds DR company salary expense / CR employee account, balanced, in the employee's currency", () => {
    const lines = buildSalaryPostingLines({ amount: 2400, currency: "aed", exchangeRate: 3.6725, expenseLedgerId: "led-exp", employeeLedgerId: "led-emp", employeeName: "Ali", period: "2026-12" });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ ledgerId: "led-exp", debit: 2400, credit: 0, currency: "AED", paymentEntryType: "debit" });
    expect(lines[1]).toMatchObject({ ledgerId: "led-emp", debit: 0, credit: 2400, currency: "AED", paymentEntryType: "credit" });
    expect(linesBalance(lines)).toBe(true);
  });

  it("reversal is the exact contra (DR employee / CR expense)", () => {
    const rev = buildSalaryReversalLines({ amount: 2400, currency: "AED", exchangeRate: 1, expenseLedgerId: "led-exp", employeeLedgerId: "led-emp", employeeName: "Ali", period: "2026-12" });
    expect(rev[0]).toMatchObject({ ledgerId: "led-emp", debit: 2400 });
    expect(rev[1]).toMatchObject({ ledgerId: "led-exp", credit: 2400 });
  });

  it("blocks posting with a clear reason when an account or the salary is missing", () => {
    const base = { amount: 100, currency: "PKR", exchangeRate: 1, employeeName: "X", period: "2026-12" };
    expect(() => buildSalaryPostingLines({ ...base, expenseLedgerId: null, employeeLedgerId: "e" })).toThrow(PayrollPostingBlocked);
    expect(blockReasonOf({ amount: 100, expenseLedgerId: null, employeeLedgerId: "e" })).toBe("missing_expense");
    expect(blockReasonOf({ amount: 100, expenseLedgerId: "x", employeeLedgerId: null })).toBe("missing_employee");
    expect(blockReasonOf({ amount: 100, expenseLedgerId: "x", employeeLedgerId: "x" })).toBe("same_account");
    expect(blockReasonOf({ amount: 0, expenseLedgerId: "x", employeeLedgerId: "y" })).toBe("zero_amount");
    expect(() => buildSalaryPostingLines({ ...base, period: "2026-13", expenseLedgerId: "x", employeeLedgerId: "y" })).toThrow(/month/i);
  });

  it("reads the new ledger columns first, then the existing ones", () => {
    expect(employeeLedgersOf({ salary_expense_account_id: "a", employee_payable_account_id: "b" })).toEqual({ expenseLedgerId: "a", employeeLedgerId: "b" });
    expect(employeeLedgersOf({ expense_ledger_id: "n1", employee_ledger_id: "n2", salary_expense_account_id: "a", employee_payable_account_id: "b" })).toEqual({ expenseLedgerId: "n1", employeeLedgerId: "n2" });
  });

  it("salary = monthly salary, else basic + allowances", () => {
    expect(salaryOf({ monthly_salary: "2400", allowance: "400" })).toEqual({ amount: 2400, basic: 2000, allowances: 400 });
    expect(salaryOf({ monthly_salary: 0, basic_salary: 1000, transport_allowance: 200 })).toEqual({ amount: 1200, basic: 1000, allowances: 200 });
  });

  it("voucher, period end, totals per currency never mixed, tickable rows", () => {
    expect(salaryVoucherNo("EMP-09", "2026-12", 1)).toBe("SAL-202612-EMP-09-S1");
    expect(salaryVoucherNo("EMP 09/x", "2026-02", 2, "R")).toBe("SAL-202602-EMP09x-R2");
    expect(periodEndDate("2026-02")).toBe("2026-02-28");
    expect(currencyTotals([{ currency: "AED", amount: 100 }, { currency: "PKR", amount: 5000 }, { currency: "AED", amount: 50 }])).toEqual([
      { currency: "PKR", amount: 5000, count: 1 }, { currency: "AED", amount: 150, count: 2 },
    ]);
    const rows = [{ status: "pending" }, { status: "posted" }, { status: "blocked" }, { status: "posted_run" }] as any;
    expect(tickableRows(rows)).toHaveLength(1);
  });

  it("only HR writers WITH the Roznamcha post right may tick", () => {
    expect(canPostSalaryTick({ isSuperAdmin: true, hrWrite: false, roznamchaPost: false })).toBe(true);
    expect(canPostSalaryTick({ hrWrite: true, roznamchaPost: true })).toBe(true);
    expect(canPostSalaryTick({ hrWrite: true, roznamchaPost: false })).toBe(false);
    expect(canPostSalaryTick({ hrWrite: false, roznamchaPost: true })).toBe(false);
  });
});

describe("payroll tick service — posting through post_roznamcha_entry", () => {
  function script(opts: { existing?: any; runPosted?: boolean; emp?: any; inScope?: boolean; uniqueRace?: boolean }) {
    handler = (text) => {
      if (text.includes("to_regclass('public.hr_payroll_postings')")) return [{ ok: true }];
      if (text.includes("FROM public.employees e") && text.includes("WHERE e.id =")) return opts.inScope === false ? [] : [{ emp: opts.emp ?? EMP, employee_name: "Ali", resolved_currency: "AED" }];
      if (text.includes("FROM public.hr_payroll_postings WHERE employee_id") && text.includes("status = 'posted'")) return opts.existing ? [opts.existing] : [];
      if (text.includes("AS run_posted")) return [{ run_posted: Boolean(opts.runPosted), transfer_posted: false }];
      if (text.includes("daily_usd_rates")) return [{ selling_rate: "3.6725" }];
      if (text.includes("max(attempt)")) return [{ n: 1 }];
      if (text.startsWith(" INSERT INTO public.hr_payroll_postings") || text.includes("INSERT INTO public.hr_payroll_postings")) {
        if (opts.uniqueRace) { const e: any = new Error("dup"); e.code = "23505"; e.constraint_name = "hr_payroll_postings_live_uidx"; throw e; }
        return [{ id: "post-1" }];
      }
      if (text.includes("post_roznamcha_entry")) return [{ id: "roz-1" }];
      return [];
    };
  }
  const rozCalls = () => log.filter((l) => l.text.includes("post_roznamcha_entry"));

  it("posts ONE entry: DR expense / CR employee, stamps the source, commits", async () => {
    script({});
    const r: any = await hrPayrollTickService.post(EMP.id, "2026-12", "user-1", ALL);
    expect(r).toMatchObject({ posted: true, postingId: "post-1", roznamchaEntryId: "roz-1", amount: 2400, currency: "AED", voucherNo: "SAL-202612-EMP-09-S1" });
    const calls = rozCalls();
    expect(calls).toHaveLength(1);
    const lines = (calls[0].vals.find((v: any) => v && v.__json) as any).__json;
    expect(lines.map((l: any) => [l.ledgerId, l.debit, l.credit])).toEqual([["led-exp", 2400, 0], ["led-emp", 0, 2400]]);
    expect(calls[0].vals).toContain("branch");
    expect(calls[0].vals).toContain("SAL-202612-EMP-09-S1");
    expect(log.some((l) => l.text.includes("source_module") && l.vals.includes("hr_payroll"))).toBe(true);
    expect(log.some((l) => l.text.includes("COMMIT"))).toBe(true);
  });

  it("is idempotent: a second tick writes nothing and returns alreadyPosted", async () => {
    script({ existing: { id: "post-1", roznamcha_entry_id: "roz-1", voucher_no: "SAL-202612-EMP-09-S1" } });
    const r: any = await hrPayrollTickService.post(EMP.id, "2026-12", "user-1", ALL);
    expect(r.alreadyPosted).toBe(true);
    expect(rozCalls()).toHaveLength(0);
    expect(log.some((l) => l.text.includes("INSERT INTO public.hr_payroll_postings"))).toBe(false);
  });

  it("a parallel tick losing the unique index is reported as already posted, never double-posted", async () => {
    script({ uniqueRace: true });
    const r: any = await hrPayrollTickService.post(EMP.id, "2026-12", "user-1", ALL);
    expect(r.alreadyPosted).toBe(true);
    expect(rozCalls()).toHaveLength(0);
  });

  it("refuses a month already posted by a Payroll Run", async () => {
    script({ runPosted: true });
    await expect(hrPayrollTickService.post(EMP.id, "2026-12", "u", ALL)).rejects.toMatchObject({ reason: "posted_elsewhere" });
    expect(rozCalls()).toHaveLength(0);
  });

  it("blocks with a clear message when the employee lacks the expense account", async () => {
    script({ emp: { ...EMP, salary_expense_account_id: null } });
    await expect(hrPayrollTickService.post(EMP.id, "2026-12", "u", ALL)).rejects.toMatchObject({ reason: "missing_expense" });
    expect(rozCalls()).toHaveLength(0);
    expect(log.some((l) => l.text.includes("ROLLBACK"))).toBe(true);
  });

  it("an employee outside the caller's scope cannot be ticked; the scope is in the WHERE", async () => {
    script({ inScope: false });
    await expect(hrPayrollTickService.post(EMP.id, "2026-12", "u", COUNTRY)).rejects.toThrow(/scope/i);
    const q = log.find((l) => l.text.includes("WHERE e.id ="))!;
    expect(q.text).toContain("e.country_id = ANY(");
    expect(q.vals).toContainEqual(["c-ae"]);
  });
});

describe("payroll tick service — database without migration 20261300", () => {
  it("post and reverse refuse with not_ready (no crash, nothing written); the list still loads", async () => {
    handler = (text) => (text.includes("to_regclass") ? [{ ok: false }] : []);
    await expect(hrPayrollTickService.post(EMP.id, "2026-12", "u", ALL)).rejects.toMatchObject({ reason: "not_ready" });
    await expect(hrPayrollTickService.reverse("22222222-2222-2222-2222-222222222222", "wrong month", "u", ALL)).rejects.toMatchObject({ reason: "not_ready" });
    expect(await hrPayrollTickService.isReady()).toBe(false);
    expect(log.some((l) => l.text.includes("hr_payroll_postings p") || l.text.includes("INSERT"))).toBe(false);
    const res = await hrPayrollTickService.list(ALL, "2026-12");
    expect(res.postingsReady).toBe(false);
    expect(log.find((l) => l.text.includes("FROM public.employees e"))!.text).not.toContain("FROM public.hr_payroll_postings");
  });
});

describe("payroll tick service — role-scoped list", () => {
  const row = (over: any = {}) => ({ emp: { ...EMP, ...over.emp }, employee_name: "Ali", country_name: "UAE", country_code: "AE", branch_name: "Dubai", branch_code: "DXB", resolved_currency: "AED", run_posted: false, transfer_posted: false, ...over });
  it("Super Admin: no geographic filter; statuses derived per row", async () => {
    handler = (text) => {
      if (text.includes("to_regclass")) return [{ ok: true }];
      if (text.includes("FROM public.employees e")) return [row(), row({ emp: { id: "2", employee_code: "E2", salary_expense_account_id: null } }), row({ emp: { id: "3", employee_code: "E3" }, posting_id: "p3", posting_amount: "2400", posting_currency: "AED", voucher_no: "V3" }), row({ emp: { id: "4", employee_code: "E4" }, run_posted: true })];
      return [];
    };
    const { rows } = await hrPayrollTickService.list(ALL, "2026-12");
    expect(rows.map((r) => r.status)).toEqual(["pending", "blocked", "posted", "posted_run"]);
    expect(rows[1].blockReason).toBe("missing_expense");
    const q = log.find((l) => l.text.includes("FROM public.employees e"))!;
    expect(q.text).toContain("AND TRUE");
    const s = payrollSummary(rows as PayrollTickRow[]);
    expect(s).toMatchObject({ employees: 4, pendingCount: 1, blockedCount: 1, postedCount: 2 });
  });
  it("Country Admin sees own country, Branch user own branch", async () => {
    handler = (text) => (text.includes("to_regclass") ? [{ ok: true }] : []);
    await hrPayrollTickService.list(COUNTRY, "2026-12");
    expect(log.find((l) => l.text.includes("FROM public.employees e"))!.text).toContain("e.country_id = ANY(");
    log.length = 0;
    await hrPayrollTickService.list(BRANCH, "2026-12");
    expect(log.find((l) => l.text.includes("FROM public.employees e"))!.text).toContain("e.city_branch_id = ANY(");
  });
});
