"use client";

import { CheckCircle2, Clock, MessageSquareText } from "lucide-react";
import { billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { when } from "@/features/clearing-agent/components/order-bill-form";
import { officeChoiceMark, officePlaces, type OfficeTask } from "@/lib/clearing/office-work";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { t } from "@/lib/i18n/ui";

export type OfficeNote = { mark: string; at: string; by: string; form?: string };
type Account = { id: string; name: string; code?: string | null; currency?: string | null; current_balance?: number | string | null };

/** Short messages in the live report: who got the customs work of each place, the account or branch, and the bill it made. */
export function CustomerOrderOfficeMessages({ lang, form, accounts }: { lang: string; form: Record<string, any>; accounts: Account[] }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const notes = (form.office_notes || {}) as Record<string, OfficeNote>, tasks = (form.office_tasks || {}) as Record<string, OfficeTask>;
  const bills = orderBills(form);
  const places = officePlaces(form).filter((p) => p.needed && (p.external ? p.accountId : p.branchId));
  if (!places.length) return null;
  return (
    <ul data-testid="office-messages" aria-label={tt("messages", "Messages")} className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
      {places.map((p) => {
        const note = notes[p.key], saved = note?.mark === officeChoiceMark(p), account = accounts.find((a) => a.id === p.accountId), task = tasks[p.key];
        const bill = bills.find((b) => b.key.startsWith(`${p.key}:`));
        return (
          <li key={p.key} className={`rounded-xl rounded-ss-sm border px-3 py-2 text-xs ${saved ? "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/50" : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"}`}>
            <p className="m-0 flex items-start gap-1.5 font-bold text-slate-900 dark:text-white"><MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-300" />{bill ? billWork(lang, bill) : p.place}</p>
            <p className="m-0 mt-0.5 text-slate-700 dark:text-slate-200">{p.external
              ? <>{p.accountName || account?.name}{account?.code && <> · <span dir="ltr">{account.code}</span></>}{account?.current_balance != null && <> · {tt("current_balance", "Balance")} {Number(account.current_balance).toLocaleString("en-US")} {account.currency || ""}</>}</>
              : <>{p.branchName}{p.userName && `, ${p.userName}`}</>}</p>
            <p className={`m-0 mt-1 flex flex-wrap items-center gap-x-1.5 font-semibold ${saved ? "text-emerald-800 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300"}`}>
              {saved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {!saved ? tt("msg_unsaved", "Not saved yet") : task?.status === "completed" ? tt("msg_done", "Work completed") : p.external ? tt("msg_account", "Saved, bill made") : task ? tt("msg_sent", "Work sent to this user") : tt("msg_mine", "Saved, your own work")}
              {saved && bill?.serials && <span className="font-mono font-medium text-slate-600 dark:text-slate-300" dir="ltr">{bill.serials.entry}</span>}
              {saved && <span className="font-medium text-slate-500 dark:text-slate-400">{note.by}, {when(note.at)}</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
