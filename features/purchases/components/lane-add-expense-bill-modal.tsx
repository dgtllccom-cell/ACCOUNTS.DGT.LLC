"use client";

/**
 * P/S General Transfer Journal → ⋮ → "Add Expense Bill" (owner design 19-Dec-2026). ONE modal replaces the old
 * "Transfer to Bill Expenses" confirm and the "Transfer Bill & Workflow Routing" popup.
 *  - Paid (or a sales bill): the load summary, where the bills stand (Purchase / Sales Expenses), the bills already saved
 *    (TX-1, TX-2 …) and the next type → "Complete & Save this bill" (the existing LaneExpenseBillsPanel and Expenses Bill form;
 *    the server keeps every rule: payment, scope, duplicate guard, debit account).
 *  - Purchase bill not fully paid: a lock box with total / paid / unpaid and an "Open Payment" link. Nothing is saved.
 */

import Link from "next/link";
import { Lock, Wallet } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { LaneExpenseBillsPanel } from "./lane-expense-bills-panel";
import { isSalesLane, laneUnpaid } from "./transfer-journal-parts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lane rows are the API's loose JSON
type Row = Record<string, any>;

const money2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function paymentHrefOf(r: Row): string {
  if (r.source_type === "local_purchase") return `/dashboard/purchase/local-purchase/${encodeURIComponent(String(r.local_purchase_id ?? r.source_id ?? ""))}/payment`;
  return "/dashboard/journal/purchase-order-payment/advance?source=booking";
}

export function AddExpenseBillModal({ T, s, load, billTypeLabel, onClose, unlocked = false }: {
  /** Super Admin and Country Admin add bills before the payment is complete (the server checks it again) */ unlocked?: boolean;
  T: (k: string, fb: string) => string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the screen helper object of the journal view
  s: any;
  load: Row;
  billTypeLabel: (sourceType: string) => string;
  onClose: () => void;
}) {
  const sales = isSalesLane(load);
  const unpaid = laneUnpaid(load);
  const dest = sales ? T("dest_sales_expenses", "Sales Expenses") : T("dest_purchase_expenses", "Purchase Expenses");
  return (
    <SimpleModal title={T("act_add_expense_bill", "Add Expense Bill")} onClose={onClose}>
      <div dir={s.dir} className="space-y-3 text-[12px]" data-testid="add-expense-bill-modal">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40">
          <span className="text-slate-500">{T("col_bill_no", "Bill No.")}</span>
          <b className="text-end font-mono" dir="ltr">{load.purchase_ref_no || load.loading_record_no || "—"}</b>
          <span className="text-slate-500">{T("col_source", "Source")}</span>
          <b className="text-end">{billTypeLabel(String(load.source_type || ""))}</b>
          <span className="text-slate-500">{T("col_loading_sno", "Loading S.No.")}</span>
          <b className="text-end font-mono" dir="ltr">{load.loading_record_no || load.container_number || "—"}</b>
          <span className="text-slate-500">{T("col_goods2", "Goods Name")}</span>
          <b className="text-end" dir="auto">{load.goods_name || "—"}</b>
          <span className="text-slate-500">{sales ? T("col_cr", "Sales Account") : T("col_dr", "Purchase Account")}</span>
          <b className="text-end" dir="auto">{(sales ? load.cr_name : load.dr_name) || "—"}</b>
        </div>

        {unpaid && !unlocked ? (
          <div className="space-y-2 rounded-xl border-2 border-rose-300 bg-rose-50 p-3 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100" data-testid="add-expense-locked" role="alert">
            <p className="flex items-center gap-2 text-[13px] font-extrabold"><Lock className="h-4 w-4" aria-hidden="true" />{T("exb_locked_title", "Bill not fully paid")}</p>
            <p>{T("exb_locked_hint", "Expense bills open after the purchase bill is fully paid. Pay the balance first, then add the expense bills here.")}</p>
            <div className="grid grid-cols-3 gap-2 text-center" dir="ltr">
              <div className="rounded-lg bg-white p-2 dark:bg-slate-900"><span className="block text-[10px] font-bold uppercase text-slate-500">{T("pay_total", "Total")}</span><b className="tabular-nums">{money2(unpaid.total)} {unpaid.currency}</b></div>
              <div className="rounded-lg bg-white p-2 dark:bg-slate-900"><span className="block text-[10px] font-bold uppercase text-slate-500">{T("pay_paid", "Paid")}</span><b className="tabular-nums text-emerald-700">{money2(unpaid.paid)}</b></div>
              <div className="rounded-lg bg-white p-2 dark:bg-slate-900"><span className="block text-[10px] font-bold uppercase text-slate-500">{T("exb_unpaid", "Unpaid")}</span><b className="tabular-nums text-rose-700">{money2(unpaid.unpaid)}</b></div>
            </div>
            <Link href={paymentHrefOf(load)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 text-[13px] font-bold text-white hover:bg-rose-700" data-testid="add-expense-open-payment">
              <Wallet className="h-4 w-4" aria-hidden="true" />{T("exb_open_payment", "Open Payment")}
            </Link>
          </div>
        ) : (
          <>
            {unpaid ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950" data-testid="add-expense-unpaid-note">{T("exb_admin_open", "Still unpaid: {amount}. You can add expense bills before the payment is complete.").replace("{amount}", `${money2(unpaid.unpaid)} ${unpaid.currency}`)}</p> : null}
            <p className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200" data-testid="add-expense-dest">
              {T("exb_goes_to", "Each bill you save here stands in {dest}. A Clearing Agent bill stands in the agent branch's Expenses.").replace("{dest}", dest)}
            </p>
            <LaneExpenseBillsPanel T={T} s={s} load={load} />
          </>
        )}
      </div>
    </SimpleModal>
  );
}
