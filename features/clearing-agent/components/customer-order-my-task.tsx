"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ClipboardList } from "lucide-react";
import { OrderBillForm } from "@/features/clearing-agent/components/order-bill-form";
import { billMoney, billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { ownOfficeWork, type OfficeTask } from "@/lib/clearing/office-work";
import { orderBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { apiGet, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";

type Row = { id: string; status: string; sender_name?: string | null };

/** The customs work this order gave the person who has it open: write its bill, then complete it. Completing closes the task in the Transfer & Handover Center too. */
export function CustomerOrderMyTask({ lang, form, orderId, userId, openKey, onBills, onCompleted }: { lang: string; form: Record<string, any>; orderId?: string | null; userId?: string; /** the work a task link asks for: its bill opens by itself */ openKey?: string | null; onBills: (bills: OrderExpenseBill[]) => Promise<void> | void; onCompleted: (key: string) => Promise<void> | void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const tasks = (form.office_tasks || {}) as Record<string, OfficeTask>;
  const mine = ownOfficeWork(form).filter((w) => w.userId === userId && tasks[w.key]?.id && tasks[w.key].userId === userId);
  const ids = mine.map((w) => tasks[w.key].id).join(",");
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<OrderExpenseBill | null>(null);
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!ids) return;
    let live = true;
    apiGet<{ transfers: Row[] }>("/api/erp/transfer-center?tab=all&limit=500").then((d) => { if (live) setRows(d.transfers || []); }).catch(() => { /* the task can still be completed */ });
    return () => { live = false; };
  }, [ids]);
  const asked = useRef("");
  useEffect(() => {
    if (!openKey || !orderId || asked.current === `${orderId}:${openKey}` || !mine.some((w) => w.key === openKey)) return;
    asked.current = `${orderId}:${openKey}`;
    const bill = orderBills(form).find((b) => b.key.startsWith(`${openKey}:branch:`));
    if (bill?.serials && tasks[openKey]?.status !== "completed") setOpen(bill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, orderId, mine.length]);
  if (!mine.length) return null;

  const bills = orderBills(form);
  const complete = async (key: string) => {
    const id = tasks[key].id!;
    setBusy(key); setError(""); setAsking("");
    try {
      await apiPost(`/api/erp/clearing-agent/customer-order/${orderId}/office-work`, { action: "complete", key });
      setRows((list) => list.map((r) => (r.id === id ? { ...r, status: "completed" } : r)));
      await onCompleted(key);
    } catch (e: any) { setError(e?.message || tt("err_complete_task", "The work was not completed. Try again.")); } finally { setBusy(""); }
  };
  const small = "rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-60";
  return (
    <section data-testid="my-task" className="rounded-xl border border-blue-300 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/40">
      <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-blue-950 dark:text-blue-100"><ClipboardList className="h-4 w-4" />{tt("my_task_title", "Your work on this order")}</h2>
      <ul className="m-0 mt-2 list-none divide-y divide-blue-200 p-0 text-xs dark:divide-blue-900">
        {mine.map((w) => {
          const task = tasks[w.key], row = rows.find((r) => r.id === task.id), done = task.status === "completed" || row?.status === "completed";
          const bill = bills.find((b) => b.key.startsWith(`${w.key}:branch:`)), amount = !bill || Number(bill.amount) > 0;
          return (
            <li key={w.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 last:pb-0">
              <div className="min-w-[200px] flex-1">
                <p className="m-0 font-bold text-slate-900 dark:text-white">{bill ? billWork(lang, bill) : w.place}</p>
                <p className="m-0 mt-0.5 text-slate-600 dark:text-slate-300">{w.branchName}{row?.sender_name ? `, ${tt("sent_by", "sent by {name}").replace("{name}", row.sender_name)}` : ""}</p>
                {asking === w.key && <p role="alert" className="m-0 mt-1 font-semibold text-amber-800 dark:text-amber-300">{tt("complete_without_amount", "The bill has no amount yet. Complete the work anyway?")}</p>}
              </div>
              {done ? <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />{tt("task_done", "Completed")}</span> : (
                <div className="flex flex-wrap gap-2">
                  {bill?.serials && <button type="button" onClick={() => setOpen(bill)} className={`${small} border border-blue-300 bg-white text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200`}>{Number(bill.amount) > 0 ? `${tt("bill_word", "Bill")}: ${billMoney(bill)}` : tt("write_bill_amount", "Write bill amount")}</button>}
                  <button type="button" disabled={busy === w.key} onClick={() => (amount || asking === w.key ? void complete(w.key) : setAsking(w.key))} className={`${small} bg-emerald-700 text-white hover:bg-emerald-800`}>{asking === w.key ? tt("yes_complete", "Yes, complete") : tt("complete_work", "Complete work")}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="m-0 mt-2 text-xs font-bold text-rose-700 dark:text-rose-300">{error}</p>}
      {open && orderId && <OrderBillForm lang={lang} order={{ ...form, id: orderId }} billKey={open.key} onClose={() => { setOpen(null); setAsking(""); }} onBills={onBills} />}
    </section>
  );
}
