"use client";

import { CurrencyName } from "@/components/i18n/currency-name";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api/client";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type EmployeeLedgerPanelProps = {
  employeeId: string;
};

export function EmployeeLedgerPanel({ employeeId }: EmployeeLedgerPanelProps) {
  const lang = useActiveLanguage();
  const [loading, setLoading] = useState(false);
  const [salaries, setSalaries] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);

  useEffect(() => {
    if (!employeeId) return;

    async function loadLedgerData() {
      setLoading(true);
      try {
        const salariesRes = await apiGet<{ records: any[] }>(`/api/erp/hr-payroll/salaries-due?employeeId=${employeeId}`);
        setSalaries(salariesRes.records || []);

        const loansRes = await apiGet<{ records: any[] }>(`/api/erp/hr-payroll/advances-loans?employeeId=${employeeId}`);
        setLoans(loansRes.records || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadLedgerData();
  }, [employeeId]);

  if (loading) {
    return <div className="text-center py-8 text-slate-400">{t(lang, "hr.l_loading_history", "Loading payroll history...")}</div>;
  }

  return (
    <div className="space-y-8">
      
      {/* Table 1: Salary History */}
      <div>
        <h4 className="text-base font-bold text-white mb-3">{t(lang, "hr.l_salary_history", "Salary History & Payment Registry")}</h4>
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">
          <table className="min-w-full text-sm text-left text-slate-300">
            <thead className="bg-slate-950 text-slate-400 uppercase text-xs font-semibold">
              <tr>
                <Th className="px-6 py-3">Month</Th>
                <Th className="px-6 py-3">Basic</Th>
                <Th className="px-6 py-3">Allowances</Th>
                <Th className="px-6 py-3">Recoveries (Adv/Loan)</Th>
                <Th className="px-6 py-3">Net Paid</Th>
                <Th className="px-6 py-3">Status</Th>
                <Th className="px-6 py-3">Payment Date</Th>
                <Th className="px-6 py-3">Roznamcha Serials</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850">
              {salaries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-500">{t(lang, "hr.l_no_salary_records", "No salary records generated.")}</td>
                </tr>
              ) : (
                salaries.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-900/40">
                    <td className="px-6 py-4 font-bold text-white">{s.salary_month}</td>
                    <td className="px-6 py-4">{s.basic_salary?.toLocaleString()} <CurrencyName code={s.currency} /></td>
                    <td className="px-6 py-4">+{s.allowances?.toLocaleString()}</td>
                    <td className="px-6 py-4 text-red-400">-{((s.advance_recovery || 0) + (s.loan_recovery || 0))?.toLocaleString()}</td>
                    <td className="px-6 py-4 font-black text-emerald-400">{s.net_salary?.toLocaleString()} <CurrencyName code={s.currency} /></td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        s.status === "Paid" 
                          ? "bg-emerald-950 text-emerald-400 border border-emerald-900" 
                          : "bg-amber-950 text-amber-400 border border-amber-900"
                      }`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-450">{s.paid_date || "-"}</td>
                    <td className="px-6 py-4 text-xs font-mono text-indigo-400">
                      <div>Accrual: {s.journal_entry_id ? "✅ Posted" : "-"}</div>
                      <div>Payment: {s.payment_journal_entry_id ? "✅ Transferred" : "-"}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Table 2: Advances & Loans */}
      <div>
        <h4 className="text-base font-bold text-white mb-3">{t(lang, "hr.l_advances_ledger", "Salary Advances & Loans Recovery Ledger")}</h4>
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">
          <table className="min-w-full text-sm text-left text-slate-300">
            <thead className="bg-slate-950 text-slate-400 uppercase text-xs font-semibold">
              <tr>
                <Th className="px-6 py-3">Type</Th>
                <Th className="px-6 py-3">Date Issued</Th>
                <Th className="px-6 py-3">Principal Amount</Th>
                <Th className="px-6 py-3">Monthly Deduction</Th>
                <Th className="px-6 py-3">Remaining Balance</Th>
                <Th className="px-6 py-3">Start Month</Th>
                <Th className="px-6 py-3">Status</Th>
                <Th className="px-6 py-3">Ledger Code</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850">
              {loans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-500">{t(lang, "hr.l_no_advances", "No active advances or loans recorded.")}</td>
                </tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-900/40">
                    <td className="px-6 py-4 font-bold text-white">{l.type}</td>
                    <td className="px-6 py-4 text-slate-400">{l.payment_date}</td>
                    <td className="px-6 py-4 font-semibold">{l.amount?.toLocaleString()} <CurrencyName code={l.currency} /></td>
                    <td className="px-6 py-4 text-red-400">-{l.monthly_deduction?.toLocaleString()} /mo</td>
                    <td className="px-6 py-4 font-black text-indigo-400">{l.remaining_balance?.toLocaleString()} <CurrencyName code={l.currency} /></td>
                    <td className="px-6 py-4">{l.start_month || "-"}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        l.status === "Active" 
                          ? "bg-indigo-950 text-indigo-400 border border-indigo-900" 
                          : "bg-slate-900 text-slate-500 border border-slate-800"
                      }`}>
                        {l.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-500">{l.payment_ledger?.code || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
