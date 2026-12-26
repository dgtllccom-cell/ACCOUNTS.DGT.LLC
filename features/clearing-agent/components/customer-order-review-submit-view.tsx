"use client";

import { AlertCircle, CheckCircle2, Printer, RefreshCw, Save } from "lucide-react";
import { CustomerOrderOtherDetails } from "@/features/clearing-agent/components/customer-order-other-details";
import { CustomerOrderReportTop } from "@/features/clearing-agent/components/customer-order-report-top";
import { orderBills, waitingBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { openContainers } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

type Props = {
  lang: SupportedLanguage;
  form: Record<string, any>;
  orderId?: string | null;
  customer?: any;
  account?: any;
  userName?: string;
  /** what still stops the order, each one starting with its part: "1A: …", "1B: …", "1C: …" */
  problems: string[];
  saving: boolean;
  onGoTo: (step: 1 | 2 | 3 | 4) => void;
  onPrint: () => void;
  onSaveDraft: () => void;
  onSubmit: () => void;
  onEditGoods: (index: number) => void;
  onRemoveGoods: (index: number) => void;
  onBills: (bills: OrderExpenseBill[]) => Promise<void> | void;
};

/** Step 5: the whole order on one sheet, and beside it what is ready, what is missing and the submit button. */
export function CustomerOrderReviewSubmitView({ lang, form, orderId, customer, account, userName, problems, saving, onGoTo, onPrint, onSaveDraft, onSubmit, onEditGoods, onRemoveGoods, onBills }: Props) {
  const tt = (key: string, fallback: string) => t(lang, `com.${key}` as never, fallback);
  const of = (part: string) => problems.filter((p) => p.startsWith(`${part}:`)).map((p) => p.slice(part.length + 1).trim());
  const waiting = waitingBills(form), bills = orderBills(form), unwritten = bills.filter((b) => !(Number(b.amount) > 0)).length;
  const checks: Array<{ name: string; step: 1 | 3 | 4; missing: string[]; later?: string }> = [
    { name: tt("check_route", "Customer and route"), step: 1, missing: of("1A") },
    { name: tt("check_offices", "Customs offices"), step: 1, missing: [], later: waiting.length ? `${tt("check_office_missing", "Office not chosen")}: ${waiting.map((b) => b.place).join(", ")}` : undefined },
    { name: tt("check_truck", "Trucks and containers"), step: 3, missing: of("1B"), later: openContainers(form).length ? `${tt("containers_open", "Container, seal or BL not written")}: ${openContainers(form).map((p) => p.to).join(", ")}` : undefined },
    { name: tt("check_goods", "Goods and weights"), step: 4, missing: of("1C") }
  ];
  const ready = !problems.length;
  const goods = ((form.goods_items || []) as any[]).filter((g) => String(g.goodsName || "").trim());
  const sum = (pick: (g: any) => unknown) => goods.reduce((n, g) => n + (Number(pick(g)) || 0), 0).toLocaleString("en-US");
  const totals: Array<[string, string]> = [[tt("total_packages_col", "Total Packages"), sum((g) => g.quantity)], [tt("total_gross_weight_col", "Total Gross Weight"), `${sum((g) => g.grossWeight || g.totalKg)} kg`], [tt("total_net_weight", "Total Net Weight"), `${sum((g) => g.netWeight || g.totalKg)} kg`]];
  const button = "inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-60";
  return (
    <div dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="grid grid-cols-1 items-start gap-4 pb-10 lg:grid-cols-[minmax(0,1fr)_300px]" data-testid="review-step">
      <div className="min-w-0 space-y-3.5">
        <CustomerOrderReportTop lang={lang} form={form} customer={customer} account={account} menu={() => null} routeMenu={() => null} title={tt("review_order", "Review the Order")} onPrint={onPrint} />
        <CustomerOrderOtherDetails lang={lang} form={form} orderId={orderId} step={5} userName={userName} stacked onEdit={onGoTo} onEditGoods={onEditGoods} onRemoveGoods={onRemoveGoods} onBills={onBills} />
      </div>
      <aside data-stay-in-view className="rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-2 dark:border-slate-800 dark:bg-slate-900" data-testid="submit-panel">
        <h2 className={`m-0 flex items-center gap-2 text-sm font-bold ${ready ? "text-emerald-800 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300"}`}>
          {ready ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}{ready ? tt("ready_to_submit", "Ready to submit") : tt("not_ready", "Some details are missing")}
        </h2>
        <ul className="m-0 mt-3 list-none space-y-2.5 p-0 text-xs">
          {checks.map((c) => {
            const bad = c.missing.length > 0;
            return (
              <li key={c.name} className="flex items-start gap-2">
                {bad ? <AlertCircle className="mt-px h-4 w-4 shrink-0 text-rose-600" /> : c.later ? <AlertCircle className="mt-px h-4 w-4 shrink-0 text-amber-600" /> : <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-emerald-600" />}
                <div className="min-w-0 flex-1"><p className="m-0 font-bold text-slate-900 dark:text-white">{c.name}</p>{[...c.missing, ...(c.later ? [c.later] : [])].map((m) => <p key={m} className={`m-0 mt-0.5 ${bad ? "text-rose-700 dark:text-rose-300" : "text-amber-800 dark:text-amber-300"}`}>{m}</p>)}</div>
                {(bad || c.later) && <button type="button" onClick={() => onGoTo(c.step)} className="shrink-0 font-bold text-blue-700 hover:underline dark:text-blue-300">{tt("complete_it", "Complete")}</button>}
              </li>
            );
          })}
        </ul>
        <dl className="m-0 mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          {[...totals, [tt("expense_bills", "Expense Bills"), unwritten ? `${bills.length} (${unwritten} ${tt("without_amount", "without amount")})` : String(bills.length)] as [string, string]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">{k}</dt><dd className="m-0 text-end font-bold tabular-nums text-slate-900 dark:text-white">{v}</dd></div>)}
        </dl>
        <div className="mt-4 space-y-2">
          <button type="button" onClick={onSubmit} disabled={saving || !ready} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>{saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{tt("confirm_submit_customer_order", "Confirm & Submit Customer Order")}</button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onPrint} className={`${button} border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100`}><Printer className="h-4 w-4" />{tt("print_or_pdf", "Print / PDF")}</button>
            <button type="button" onClick={onSaveDraft} disabled={saving} className={`${button} border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100`}><Save className="h-4 w-4" />{tt("save_draft", "Save Draft")}</button>
          </div>
        </div>
      </aside>
    </div>
  );
}
