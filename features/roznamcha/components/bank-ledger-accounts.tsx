"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

/** One bank / cash account as the accounts register reports it (read only). */
type BankRow = {
  accountId: string; accountCode: string; accountName: string; accountCategory: string; subType: string;
  branchName: string; countryName: string; currency: string; ledgerCurrency?: string;
  debitTotal: number; creditTotal: number; currentBalance: number; firstEntryDate: string | null; lastEntryDate: string | null;
};

/** Bank and cash accounts are the ones whose category or sub-type names a bank, cash or safe. */
export function isBankAccount(r: Pick<BankRow, "accountCategory" | "subType">): boolean {
  return /bank|cash|safe|بینک|بنك|بانک|نقد|تجوری/i.test(`${r.accountCategory ?? ""} ${r.subType ?? ""}`);
}

const hasEntries = (r: BankRow) => Number(r.debitTotal) !== 0 || Number(r.creditTotal) !== 0 || Boolean(r.firstEntryDate);
const money = (v: number) => Math.abs(Number(v) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Owner audit 1-Jan-2027: the Bank Report showed nothing because it reads only the cheque register, while the bank payments are
 * posted in the Roznamcha. This part lists every bank / cash account that has entries in the ledger, in the account's own
 * currency, with its debit, credit and balance; the account number opens the account's ledger. Nothing is written.
 */
export function BankLedgerAccounts({ lang }: { lang?: string }) {
  const s = useErpScreen("bankled", lang);
  const [rows, setRows] = useState<BankRow[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/erp/accounting/reports/accounts/general?limit=2000&language=${encodeURIComponent(lang || "en")}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (live) setRows(((j?.data?.rows ?? j?.data?.accounts ?? []) as BankRow[]).filter((r) => isBankAccount(r) && hasEntries(r))); })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [lang]);

  return (
    <section dir={s.dir} data-testid="bank-ledger-accounts" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1b2f7a] px-4 py-2 text-white">
        <h3 className="m-0 text-sm font-black">{s.t("title", "Bank accounts in the ledger")}</h3>
        <span className="text-[11px] font-semibold text-indigo-100">{s.t("note", "From the Roznamcha entries, in each account's own currency.")}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-xs">
          <thead className="bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <tr>
              <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_no", "Account No.")}</th>
              <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_name", "Account Name")}</th>
              <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_branch", "Branch / Country")}</th>
              <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_currency", "Currency")}</th>
              <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_dates", "First / last entry")}</th>
              <th className={`px-3 py-2 ${s.textEnd}`}>{s.t("col_dr", "DR")}</th>
              <th className={`px-3 py-2 ${s.textEnd}`}>{s.t("col_cr", "CR")}</th>
              <th className={`px-3 py-2 ${s.textEnd}`}>{s.t("col_balance", "Balance")}</th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr><td colSpan={8} className="px-3 py-4 text-center text-slate-500">{s.t("loading", "Loading the bank accounts…")}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-4 text-center text-slate-500">{s.t("empty", "No bank account has entries yet.")}</td></tr>
            ) : rows.map((r) => {
              const bal = Number(r.currentBalance) || 0;
              return (
                <tr key={r.accountId} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 font-bold"><Link className="text-blue-700 underline" href={`/dashboard/ledger/detailed?account=${encodeURIComponent(r.accountCode)}`}><bdi dir="ltr">{r.accountCode}</bdi></Link></td>
                  <td className="px-3 py-2 font-semibold">{r.accountName}</td>
                  <td className="px-3 py-2">{[r.branchName, r.countryName].filter((x) => x && x !== "-").join(" · ")}</td>
                  <td className="px-3 py-2"><bdi dir="ltr">{r.ledgerCurrency || r.currency}</bdi></td>
                  <td className="px-3 py-2"><bdi dir="ltr">{[r.firstEntryDate, r.lastEntryDate].filter(Boolean).join(" → ") || "—"}</bdi></td>
                  <td className={`px-3 py-2 ${s.textEnd}`}><bdi dir="ltr">{money(r.debitTotal)}</bdi></td>
                  <td className={`px-3 py-2 ${s.textEnd}`}><bdi dir="ltr">{money(r.creditTotal)}</bdi></td>
                  <td className={`px-3 py-2 font-bold ${s.textEnd} ${bal < 0 ? "text-emerald-700" : "text-red-700"}`}><bdi dir="ltr">{money(bal)} {bal < 0 ? "CR" : bal > 0 ? "DR" : ""}</bdi></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
