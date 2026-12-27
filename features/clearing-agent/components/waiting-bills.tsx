"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, CircleAlert, Printer } from "lucide-react";
import { OrderBillForm, billKindName, canPostBills, when } from "@/features/clearing-agent/components/order-bill-form";
import { billMoney } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { apiGet } from "@/lib/api/client";
import { billTotals, orderBills, type BillAccount, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { afterClosing } from "@/features/clearing-agent/components/paper-view";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { openOrderBillPrint } from "@/lib/reports/order-bill-print";
import { t } from "@/lib/i18n/ui";

type Order = Record<string, any> & { id: string };
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };

/** The part of the Roznamcha that is not booked yet: Shipping & Clearing bills that were transferred here, in red until the branch, country or Super Admin posts them. */
export function WaitingBills({ lang, onPosted }: { lang: string; onPosted?: () => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), admin = canPostBills(useBranchUserContext().context);
  const router = useRouter(), path = usePathname(), asked = useSearchParams().get("bill");
  const shown = useRef(""), [list, setList] = useState<Array<{ order: Order; keys: string[] }>>([]), [open, setOpen] = useState<{ order: Order; key: string } | null>(null);
  const load = useCallback(() => apiGet<{ waiting: Array<{ order: Order; keys: string[] }> }>("/api/erp/clearing-agent/waiting-bills").then((d) => { setList(d.waiting ?? []); return d.waiting ?? []; }).catch(() => []), []);
  useEffect(() => { void load(); const again = () => { if (document.visibilityState === "visible") void load(); }; document.addEventListener("visibilitychange", again); return () => document.removeEventListener("visibilitychange", again); }, [load]);
  // a task's link opens its bill, once: reading the list again must not open a bill that was closed
  useEffect(() => { if (!asked || shown.current === asked) return; const at = asked.indexOf("|"), x = list.find((w) => w.order.id === asked.slice(0, at) && w.keys.includes(asked.slice(at + 1))); if (x) { shown.current = asked; setOpen({ order: x.order, key: asked.slice(at + 1) }); } }, [asked, list]);
  const rows = list.flatMap(({ order, keys }) => orderBills(order).filter((b) => keys.includes(b.key)).map((bill) => ({ order, bill })));
  const close = () => { setOpen(null); if (asked) afterClosing(() => router.replace(path as never)); void load(); };
  if (!rows.length && !open) return null;
  const th = "whitespace-nowrap px-3 py-2.5 !text-start font-bold", td = "px-3 py-2.5 align-top", soft = "mt-0.5 block font-normal opacity-80";
  const account = (a?: BillAccount | null) => <><b>{a?.name ?? "—"}</b><span className={`${soft} font-mono`} dir="ltr">{a?.code}</span></>;
  const sums = billTotals(rows.map((r) => r.bill)).map(([c, v]) => `${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`).join(" + ");
  return (
    <section data-testid="waiting-bills" data-no-hover-title className="overflow-hidden rounded-2xl border-2 border-rose-500 bg-white text-start text-xs dark:bg-slate-900">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-rose-600 px-4 py-2.5 text-white"><CircleAlert className="h-5 w-5" /><h2 className="m-0 text-sm font-bold text-white">{tt("wb_title", "Shipping & Clearing bills not posted yet")} ({rows.length})</h2><span className="me-auto text-rose-50">{tt("wb_sub", "DR and CR go to the ledger only after posting.")}</span><b className="tabular-nums" dir="ltr">{sums}</b></header>
      <div className="overflow-x-auto"><table data-no-cards className="w-full border-collapse text-xs text-rose-700 dark:text-rose-300">
        <thead className="border-b border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/50"><tr>{[tt("date", "Date"), tt("bill", "Bill"), tt("customer", "Customer"), tt("branch", "Branch"), "DR", "CR", tt("amount", "Amount"), tt("wb_by", "Transferred By")].map((h) => <th key={h} className={th}>{h}</th>)}<th className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
        <tbody>{rows.map(({ order: o, bill: b }) => <tr key={o.id + b.key} data-testid="waiting-bill" onClick={() => setOpen({ order: o, key: b.key })} className="cursor-pointer border-b border-rose-100 last:border-0 hover:bg-rose-50 dark:border-rose-950 dark:hover:bg-rose-950/40">
          <td className={`${td} whitespace-nowrap`}>{day(b.date)}</td>
          <td className={`${td} whitespace-nowrap`}><b>{billKindName(lang, b.type, b.hired)}</b><span className={`${soft} font-mono`} dir="ltr">{b.serials?.entry}</span></td>
          <td className={`${td} min-w-[130px]`}><b>{o.customer_name || "—"}</b><span className={`${soft} font-mono`} dir="ltr">{o.order_no}</span></td>
          <td className={`${td} min-w-[110px]`}><b>{b.branchName}</b><span className={soft}>{b.countryName}</span></td>
          <td className={`${td} min-w-[130px]`}>{account(b.debit)}</td><td className={`${td} min-w-[130px]`}>{account(b.credit)}</td>
          <td className={`${td} whitespace-nowrap font-bold tabular-nums`}>{billMoney(b)}</td>
          <td className={`${td} min-w-[110px]`}>{b.sentBy || "—"}<span className={soft}>{when(b.sentAt)}</span></td>
          <td className={`${td} whitespace-nowrap text-end`}><span className="inline-flex gap-1.5"><button type="button" aria-label={`${tt("print_or_pdf", "Print / PDF")}, ${b.serials?.entry}`} onClick={(e) => { e.stopPropagation(); void openOrderBillPrint({ lang: lang as never, order: o, bill: b }); }} className="grid h-9 w-9 place-items-center rounded-lg border border-rose-300 hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-950"><Printer className="h-4 w-4" /></button>
            <button type="button" data-testid="check-post" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-700 px-3 font-bold text-white hover:bg-rose-800"><CheckCircle2 className="h-4 w-4" />{admin ? tt("wb_check", "Check and post") : tt("view_bill", "View bill")}</button></span></td>
        </tr>)}</tbody>
      </table></div>
      {open && <OrderBillForm key={open.order.id + open.key} lang={lang} order={open.order} billKey={open.key} startView onClose={close} onBills={(expense_bills: OrderExpenseBill[]) => { if (expense_bills.find((b) => b.key === open.key)?.status === "posted") onPosted?.(); }} />}
    </section>
  );
}
