"use client";

import { Receipt } from "lucide-react";
import { t } from "@/lib/i18n/ui";

/** Asked beside every choice that can cost money: does it have an expense bill? Yes makes the bill by itself when the order is saved. */
export function CustomerOrderBillChoice({ lang, slot, name, form, onChange, className = "" }: { lang: string; slot: string; name?: string; form: { bill_choices?: Record<string, boolean> }; onChange: (slot: string, on: boolean) => void; className?: string }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const on = form.bill_choices?.[slot] !== false;
  const seg = (active: boolean, tone: string) => `flex-1 rounded-md px-2 py-1 text-xs font-bold ${active ? `${tone} text-white` : "text-slate-600 dark:text-slate-300"}`;
  return (
    <div role="group" aria-label={`${tt("has_expense_bill", "Expense bill")}: ${name || slot}`} data-testid={`bill-choice-${slot}`} className={`flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-1.5 dark:bg-slate-800 ${className}`}>
      <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"><Receipt className="h-3.5 w-3.5 shrink-0 text-blue-600" /><span className="min-w-0 break-words">{tt("has_expense_bill", "Expense bill")}{name ? `: ${name}` : ""}</span></span>
      <span className="flex w-24 shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
        <button type="button" aria-pressed={on} onClick={() => onChange(slot, true)} className={seg(on, "bg-blue-600")}>{tt("yes", "Yes")}</button>
        <button type="button" aria-pressed={!on} onClick={() => onChange(slot, false)} className={seg(!on, "bg-slate-700")}>{tt("no", "No")}</button>
      </span>
    </div>
  );
}
