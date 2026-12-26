"use client";

import { useState } from "react";
import { Landmark, Plus, Receipt, Truck, User, Warehouse } from "lucide-react";
import { BillStatusChip, OrderBillForm } from "@/features/clearing-agent/components/order-bill-form";
import { orderBills, waitingBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { t } from "@/lib/i18n/ui";

export const billMoney = (b: OrderExpenseBill) => `${Number(b.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${b.baseCurrency || b.currency || ""}`.trim();

export function billWork(lang: string, b: OrderExpenseBill): string {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const work = { loading: tt("bill_loading", "Loading customs"), transit: tt("bill_transit", "Transit customs"), re_export: tt("bill_reexport", "Import and re-export customs"), import: tt("bill_import", "Import customs"), receiving: tt("bill_receiving", "Receiving customs"), truck: tt("bill_truck", "Truck"), customer: tt("bill_customer", "Customer order"), warehouse: tt("bill_warehouse", "Warehouse"), cross_stuffing: tt("cross_stuffing", "Cross-Stuffing"), other: tt("bill_other", "Other expenses") }[b.work];
  return `${work}: ${b.place}`;
}

/** Bills this order makes by itself, in the live report: who each one is for, its number and whether its amount is written. */
export function CustomerOrderExpenseBills({ lang, form, orderId, onBills, onAddOther }: { lang: string; form: Record<string, any>; orderId?: string | null; onBills: (bills: OrderExpenseBill[]) => Promise<void> | void; onAddOther?: (title: string) => void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [open, setOpen] = useState<OrderExpenseBill | null>(null);
  const [other, setOther] = useState("");
  const bills = orderBills(form), waiting = waitingBills(form);
  return (
    <div data-testid="report-bills">
      {!bills.length && !waiting.length && <p className="m-0 py-2 text-xs text-slate-500">{tt("bills_none", "A bill is made here when an office or truck is chosen.")}</p>}
      <ul className="m-0 list-none divide-y divide-slate-100 p-0 text-xs dark:divide-slate-800">
        {bills.map((b) => {
          const Icon = b.type === "truck" ? Truck : b.type === "customer" ? User : b.type === "warehouse" ? Warehouse : b.type === "other" ? Receipt : Landmark;
          return (
            <li key={b.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <Icon className="h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-[180px] flex-1">
                <p className="m-0 font-bold text-slate-900 dark:text-white">{b.partyName}{b.userName || b.accountNo ? <span className="font-medium text-slate-500 dark:text-slate-400"> {b.userName || b.accountNo}</span> : null}</p>
                <p className="m-0 mt-0.5 text-slate-500 dark:text-slate-400">{billWork(lang, b)}{b.serials ? <> · <span className="font-mono" dir="ltr">{b.serials.entry}</span></> : null}</p>
                {b.offOrder && <p className="m-0 mt-0.5 font-semibold text-rose-700 dark:text-rose-300">{tt("bill_off_order", "No longer on this order. Check this bill.")}</p>}
              </div>
              {b.serials ? (
                <>
                  <span className={`font-semibold ${Number(b.amount) > 0 ? "text-slate-900 dark:text-white" : "text-amber-700 dark:text-amber-300"}`}>{Number(b.amount) > 0 ? billMoney(b) : tt("bill_no_amount", "Amount not written")}</span>
                  <BillStatusChip lang={lang} bill={b} />
                  <button type="button" onClick={() => setOpen(b)} className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300">{tt("open_bill", "Open bill")}</button>
                </>
              ) : <span className="font-semibold text-slate-500 dark:text-slate-400">{tt("bill_on_save", "Made when you save")}</span>}
            </li>
          );
        })}
        {waiting.map((b) => <li key={`w${b.key}`} className="flex justify-between gap-3 py-2.5 text-slate-500 dark:text-slate-400"><span>{billWork(lang, b)}</span><span className="text-end">{b.partyKind === "account" ? tt("bill_wait_account", "Choose the account first") : tt("bill_wait_branch", "Choose the branch first")}</span></li>)}
      </ul>
      {onAddOther && (
        <form onSubmit={(e) => { e.preventDefault(); if (other.trim()) { onAddOther(other.trim()); setOther(""); } }} className="mt-2 flex gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <input data-testid="other-bill" aria-label={tt("other_bill_name", "Other expense, for example port storage")} placeholder={tt("other_bill_name", "Other expense, for example port storage")} value={other} onChange={(e) => setOther(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          <button type="submit" className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-bold text-blue-700 dark:border-slate-700 dark:text-blue-300"><Plus className="h-3.5 w-3.5" />{tt("add_other_bill", "Add other bill")}</button>
        </form>
      )}
      {open && orderId && <OrderBillForm lang={lang} order={{ ...form, id: orderId }} billKey={open.key} onClose={() => setOpen(null)} onBills={onBills} />}
    </div>
  );
}

/** The four numbers every bill has: whole company, country, branch and the entry itself. */
export function BillSerials({ lang, serials }: { lang: string; serials: NonNullable<OrderExpenseBill["serials"]> }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  return (
    <dl data-testid="bill-serials" className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 text-xs dark:border-slate-700 dark:bg-slate-700">
      {([[tt("serial_super", "Super Admin Serial"), serials.superAdmin], [tt("country_serial", "Country Serial"), serials.country], [tt("branch_serial", "Branch Serial"), serials.branch], [tt("entry_serial", "Entry Serial"), serials.entry]] as const).map(([k, v]) => (
        <div key={k} className="bg-white px-3 py-2 dark:bg-slate-900"><dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt><dd className="m-0 mt-0.5 font-mono font-bold text-slate-900 dark:text-white" dir="ltr">{v}</dd></div>
      ))}
    </dl>
  );
}
