"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Pencil, Plus, Printer, Trash2, Loader2, CornerDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleModal } from "@/components/ui/simple-modal";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiFetch } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { isPurchaseExpenseKind, purchaseExpenseKindKey, summarizeLinkedExpenseBills } from "@/lib/finance/purchase-expense-bill";
import { KIND_FALLBACK, purchaseExpenseBillHref } from "@/features/expenses/components/purchase-expense-add-flow";

export type PurchaseLinkedBill = {
  id: string;
  billExpenseId: string;
  serialNo: string;
  billDate: string | null;
  billName: string;
  expenseKind: string;
  baseCurrency: string;
  grandTotal: number;
  transferred: boolean;
  journalNo: string | null;
  voucherNo: string | null;
  entrySerial: string | null;
  transferredOn: string | null;
  debitLedgerId: string | null;
  creditLedgerId: string | null;
  debitLedgerName: string | null;
  creditLedgerName: string | null;
  branchName: string;
  countryName: string;
  createdByName: string;
};

export type PurchaseBillHead = {
  id: string;
  billNo: string | null;
  sourceModule: string;
  manualBillNo: string | null;
  transactionDate: string | null;
  partyName: string | null;
  partyAccountNo: string | null;
  branchLabel: string;
  countryName: string | null;
  currency: string | null;
  originalBillAmount: number;
  expenseTotal: number;
  functionalCurrency?: string | null;
  status: string;
};

function money(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(d: string | null | undefined) {
  return d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—";
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function useKindLabel(s: ReturnType<typeof useErpScreen>) {
  return (k: string) => (isPurchaseExpenseKind(k) ? s.t(purchaseExpenseKindKey(k), KIND_FALLBACK[k]) : k);
}

function StatusPill({ transferred, s }: { transferred: boolean; s: ReturnType<typeof useErpScreen> }) {
  return transferred ? (
    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">{s.t("st_transferred", "TRANSFERRED")}</span>
  ) : (
    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-black text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">{s.t("st_open", "OPEN")}</span>
  );
}

/** Nested "Expense bills of <bill no>" table shown under a purchase bill row. */
export function PurchaseLinkedBillsTable({ bill, bills, colSpan, lang }: { bill: PurchaseBillHead; bills: PurchaseLinkedBill[]; colSpan: number; lang?: string }) {
  const s = useErpScreen("pexp", lang);
  const router = useRouter();
  const kindLabel = useKindLabel(s);
  if (bills.length === 0) return null;
  return (
    <tr className="bg-slate-50/70 dark:bg-slate-900/40">
      <td colSpan={colSpan} className="border-s-4 border-s-blue-600 px-3 py-2">
        <div dir={s.dir} className="overflow-hidden rounded-lg border bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 border-b px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-800 dark:text-slate-200">
            <CornerDownRight className="h-3.5 w-3.5 rtl:-scale-x-100" /> {s.t("expense_bills_of", "Expense bills of")} {bill.billNo} <span className="font-normal text-slate-400">({bills.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("date", "Date")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("user", "User")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("expense_bill_no", "Expense bill no.")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("branch", "Branch")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("journal_col", "Journal (Roznamcha)")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("remarks_col", "Remarks / details")}</th>
                  <th className="px-3 py-1.5 text-end">{s.t("col_amount", "Amount")}</th>
                  <th className={`px-3 py-1.5 ${s.textStart}`}>{s.t("transferred_ledger", "Transferred · ledger")}</th>
                  <th className="px-3 py-1.5 text-center">{s.t("status", "Status")}</th>
                  <th className="px-3 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3 py-1.5">{fmtDate(b.billDate)}</td>
                    <td className="px-3 py-1.5">{b.createdByName || "—"}</td>
                    <td className="px-3 py-1.5"><span className="font-mono font-semibold text-blue-700 dark:text-blue-300">{b.serialNo}</span><span className="block text-[10px] text-slate-400">{kindLabel(b.expenseKind)}</span></td>
                    <td className="px-3 py-1.5">{b.branchName}<span className="block text-[10px] text-slate-400">{b.countryName}</span></td>
                    <td className="px-3 py-1.5">
                      {b.transferred ? (
                        <><span className="font-semibold">{s.t("journal_voucher", "Journal Voucher")}</span><span className="block text-[10px] text-slate-400">{b.journalNo || b.voucherNo}{b.entrySerial ? ` · ${b.entrySerial}` : ""}</span></>
                      ) : <span className="text-slate-400">{s.t("not_transferred", "Not transferred")}</span>}
                    </td>
                    <td className="px-3 py-1.5"><span className="font-semibold">{b.billName}</span><span className="block text-[10px] text-slate-400">{kindLabel(b.expenseKind)} · {fmtDate(b.billDate)} · {s.t("against", "against")} {bill.billNo}</span></td>
                    <td className="px-3 py-1.5 text-end font-mono font-bold">{b.baseCurrency} {money(b.grandTotal)}</td>
                    <td className="px-3 py-1.5">
                      {b.transferred ? (
                        <span className="text-[10px] text-slate-500">{s.t("on", "On")} {fmtDate(b.transferredOn)}
                          <span className="ms-1 inline-flex gap-1"><span className="rounded bg-emerald-50 px-1 font-bold text-emerald-700">Dr ✓</span><span className="rounded bg-emerald-50 px-1 font-bold text-emerald-700">Cr ✓</span></span>
                        </span>
                      ) : "—"}
                    </td>
                    <td className="px-3 py-1.5 text-center"><StatusPill transferred={b.transferred} s={s} /></td>
                    <td className="px-3 py-1.5 text-center">
                      {!b.transferred && (
                        <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={() => router.push(purchaseExpenseBillHref(bill.id, { expenseBillId: b.id }))}>
                          <Pencil className="me-1 h-3 w-3" />{s.t("edit", "Edit")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </td>
    </tr>
  );
}

/** Step 7 — the purchase bill with its expense bills (opens after a bill is saved; also from the row menu). */
export function PurchaseBillExpensesModal({
  bill,
  bills,
  lang,
  scopeLabel,
  savedNotice,
  onClose,
  onAddBill,
  onChanged
}: {
  bill: PurchaseBillHead;
  bills: PurchaseLinkedBill[];
  lang?: string;
  scopeLabel: string;
  savedNotice?: boolean;
  onClose: () => void;
  onAddBill: () => void;
  onChanged: () => void;
}) {
  const s = useErpScreen("pexp", lang);
  const router = useRouter();
  const kindLabel = useKindLabel(s);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const sum = summarizeLinkedExpenseBills(bills.map((b) => ({ grandTotal: b.grandTotal, transferred: b.transferred })));
  const expenses = Number(bill.expenseTotal || 0) + sum.total;
  const cur = (bill.currency || "").toUpperCase();
  const expCur = (bills[0]?.baseCurrency || bill.functionalCurrency || cur).toUpperCase();
  // Money is never added across currencies: the final amount is shown only when the bill and its expenses share one currency.
  const sameCurrency = !cur || !expCur || cur === expCur;
  const finalAmount = sameCurrency ? Number(bill.originalBillAmount || 0) + expenses : null;
  const finalText = finalAmount === null ? s.t("final_mixed", "different currencies — not added") : `${cur} ${money(finalAmount)}`;

  async function transfer(b: PurchaseLinkedBill) {
    setErr(null);
    if (!b.debitLedgerId || !b.creditLedgerId) {
      router.push(purchaseExpenseBillHref(bill.id, { expenseBillId: b.id }));
      return;
    }
    setBusyId(b.id);
    try {
      await apiFetch("/api/erp/expenses/transfer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ billId: b.id, debitLedgerId: b.debitLedgerId, creditLedgerId: b.creditLedgerId })
      });
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(b: PurchaseLinkedBill) {
    if (!confirm(s.t("remove_confirm", "Remove this expense bill? It is not transferred yet, so nothing is posted."))) return;
    setErr(null);
    setBusyId(b.id);
    try {
      await apiFetch(`/api/erp/bill-expenses/purchase-expense-bills?id=${b.id}`, { method: "DELETE" });
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  function print() {
    const rows = bills.map((b) => `<tr><td>${esc(b.serialNo)}</td><td>${esc(b.billName)}</td><td>${esc(kindLabel(b.expenseKind))}</td><td>${esc(fmtDate(b.billDate))}</td><td style="text-align:end">${esc(b.baseCurrency)} ${money(b.grandTotal)}</td><td>${esc(b.transferred ? s.t("st_transferred", "TRANSFERRED") : s.t("st_open", "OPEN"))}</td></tr>`).join("");
    const html = `<!doctype html><html dir="${s.dir}"><head><meta charset="utf-8"><style>@page{size:A4;margin:14mm}body{font-family:'Segoe UI',Tahoma,sans-serif;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:start}th{background:#f1f5f9;font-size:10px}</style></head><body>
      <h2>${esc(bill.billNo)} — ${esc(s.t("expense_bills", "Expense bills"))}</h2>
      <div>${esc(s.t("party", "Party"))}: ${esc(bill.partyName || "—")} · ${esc(bill.branchLabel)}</div>
      <div>${esc(s.t("bill_amount", "Bill amount"))}: ${esc(cur)} ${money(bill.originalBillAmount)} · ${esc(s.t("expenses", "Expenses"))}: ${esc(expCur)} ${money(expenses)} · ${esc(s.t("final_amount", "Final amount"))}: ${esc(finalText)}</div>
      <table><thead><tr><th>${esc(s.t("expense_bill_no", "Expense bill no."))}</th><th>${esc(s.t("bill_name", "Bill name"))}</th><th>${esc(s.t("type", "Type"))}</th><th>${esc(s.t("date", "Date"))}</th><th>${esc(s.t("col_amount", "Amount"))}</th><th>${esc(s.t("status", "Status"))}</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    printStore.openPrint(html, `${bill.billNo ?? ""} — ${s.t("expense_bills", "Expense bills")}`, { lang: s.lang });
  }

  const statusPending = bill.status !== "closed";
  return (
    <SimpleModal
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          {bill.billNo}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${statusPending ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>{statusPending ? s.t("st_pending", "PENDING") : s.t("st_completed", "COMPLETED")}</span>
          <span className="ms-2 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">{scopeLabel}</span>
        </span>
      }
      className="max-w-5xl w-[96vw]"
    >
      <div dir={s.dir} className="space-y-3 p-4" data-testid="pexp-summary-modal">
        {savedNotice && <p className="rounded-md bg-slate-900 px-3 py-1.5 text-center text-xs font-bold text-white">{s.t("bill_saved", "Bill saved")}</p>}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <section className="rounded-xl border border-t-4 border-t-blue-500 p-3 text-xs dark:border-slate-800">
            <h3 className="mb-1 text-sm font-black">{s.t("h_bill", "Bill")}</h3>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("source", "Source")}</span><b className="uppercase">{s.tGlobal(`bexp.tab_${bill.sourceModule}`, bill.sourceModule)}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("manual_ref", "Manual ref")}</span><b>{bill.manualBillNo || "—"}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("date", "Date")}</span><b>{fmtDate(bill.transactionDate)}</b></div>
          </section>
          <section className="rounded-xl border border-t-4 border-t-emerald-600 p-3 text-xs dark:border-slate-800">
            <h3 className="mb-1 text-sm font-black">{s.t("party", "Party")}</h3>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("name", "Name")}</span><b>{bill.partyName || "—"}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("account", "Account")}</span><b className="font-mono">{bill.partyAccountNo || "—"}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("branch", "Branch")}</span><b>{bill.branchLabel} · {bill.countryName || ""}</b></div>
          </section>
          <section className="rounded-xl border border-t-4 border-t-rose-500 p-3 text-xs dark:border-slate-800">
            <h3 className="mb-1 text-sm font-black">{s.t("h_amounts", "Amounts")}</h3>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("bill_amount", "Bill amount")} ({cur})</span><b className="font-mono">{money(bill.originalBillAmount)}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">{s.t("expenses", "Expenses")} ({expCur})</span><b className="font-mono">{money(expenses)}</b></div>
            <div className="flex justify-between text-blue-700 dark:text-blue-300"><span>{s.t("final_amount", "Final amount")}</span><b className="font-mono">{finalText}</b></div>
          </section>
        </div>

        <div className="overflow-x-auto rounded-xl border dark:border-slate-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("expense_bill", "Expense bill")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("category", "Category")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("date", "Date")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_amount", "Amount")}</th>
                <th className="px-3 py-2 text-center">{s.t("status", "Status")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bills.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">{s.t("no_bills_yet", "No expense bills for this purchase bill yet.")}</td></tr>
              ) : bills.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2"><span className="font-mono font-semibold text-blue-700 dark:text-blue-300">{b.serialNo}</span><span className="block text-[10px] text-slate-500">{b.billName}</span></td>
                  <td className="px-3 py-2"><span className="rounded border bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold dark:border-slate-700 dark:bg-slate-800">{kindLabel(b.expenseKind)}</span></td>
                  <td className="px-3 py-2">{fmtDate(b.billDate)}</td>
                  <td className="px-3 py-2 text-end font-mono">{b.baseCurrency} {money(b.grandTotal)}</td>
                  <td className="px-3 py-2 text-center"><StatusPill transferred={b.transferred} s={s} /></td>
                  <td className="px-3 py-2">
                    {b.transferred ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{b.journalNo || b.voucherNo}</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={busyId === b.id} onClick={() => transfer(b)}>
                          {busyId === b.id ? <Loader2 className="me-1 h-3 w-3 animate-spin" /> : <CheckCircle2 className="me-1 h-3 w-3" />}{s.t("transfer_to_journal", "Transfer to Journal")}
                        </Button>
                        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => router.push(purchaseExpenseBillHref(bill.id, { expenseBillId: b.id }))}>
                          <Pencil className="me-1 h-3 w-3" />{s.t("edit", "Edit")}
                        </Button>
                        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px] text-rose-600" disabled={busyId === b.id} onClick={() => remove(b)}>
                          <Trash2 className="me-1 h-3 w-3" />{s.t("remove", "Remove")}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-blue-50/60 text-xs font-bold dark:bg-blue-950/30">
              <tr>
                <td colSpan={3} className="px-3 py-2 text-end">{s.t("expenses_total_final", "Expenses total / Final amount of this bill")}</td>
                <td className="px-3 py-2 text-end font-mono">{expCur} {money(expenses)}</td>
                <td colSpan={2} className="px-3 py-2">{s.t("final", "Final")}: {finalText}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {err && <p className="rounded-md bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" role="alert">{err}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 dark:border-slate-800">
          <div className="flex gap-2">
            <Button size="sm" onClick={onAddBill} className="bg-blue-600 text-white hover:bg-blue-700"><Plus className="me-1 h-3.5 w-3.5" />{s.t("add_bill", "Add Bill")}</Button>
            <Button size="sm" variant="outline" onClick={print}><Printer className="me-1 h-3.5 w-3.5" />{s.t("print", "Print")}</Button>
          </div>
          <Button size="sm" variant="outline" onClick={onClose}>{s.t("close", "Close")}</Button>
        </div>
      </div>
    </SimpleModal>
  );
}
