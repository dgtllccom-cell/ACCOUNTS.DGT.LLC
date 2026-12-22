"use client";

import React from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CheckCircle2, Circle, FileText, Truck, Wallet, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";

export type TransferStatusLine = { ledger: string; description: string; debit: string; credit: string };

export type TransferStatusBill = {
  billNo: string;
  transferredAt: string;
  journalNo: string;
  debit: string;
  credit: string;
  total: string;
  paid: string;
  balance: string;
  warehouseDone: boolean;
  goods: string;
  supplier: string;
  quantity: string;
  status: string;
  globalSerial: string;
  countrySerial: string;
  branchSerial: string;
  billSerial: string;
  rozLines: TransferStatusLine[];
  journalLines: TransferStatusLine[];
};

/** Full-size result screen shown after a Local Purchase bill is transferred to the ledger and Roznamcha. */
export function LocalPurchaseTransferStatus({ lang, bill, onClose, onPayment, onLoading, onVoucher }: { lang: string; bill: TransferStatusBill; onClose: () => void; onPayment: () => void; onLoading: () => void; onVoucher: () => void }) {
  const L = (key: string, fallback: string) => t(lang as never, key as never, fallback);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const action = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-bold";
  const card = "rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900";

  const Section = ({ title, rows }: { title: string; rows: Array<[string, string]> }) => (
    <section className={card}>
      <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-500">{title}</h3>
      <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-end font-bold" dir="auto">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  const LinesTable = ({ title, lines }: { title: string; lines: TransferStatusLine[] }) => (
    <section className={card}>
      <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-500">{title}</h3>
      {lines.length === 0 ? (
        <p className="py-3 text-center text-xs text-slate-400">{L("lpts.no_lines", "No lines to show.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="py-1 text-start font-semibold">{L("lpts.col_desc", "Description")}</th>
                <th className="py-1 text-end font-semibold">{L("lpts.col_dr", "Debit")}</th>
                <th className="py-1 text-end font-semibold">{L("lpts.col_cr", "Credit")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lines.map((line, i) => (
                <tr key={i}>
                  <td className="py-1.5 text-start"><div className="font-bold">{line.ledger || "—"}</div><div className="text-[11px] text-slate-500" dir="auto">{line.description}</div></td>
                  <td className="py-1.5 text-end font-mono" dir="ltr">{line.debit}</td>
                  <td className="py-1.5 text-end font-mono" dir="ltr">{line.credit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const steps: Array<[string, boolean]> = [
    [L("lpts.step_accept", "Bill accepted"), true],
    [L("lpts.step_journal", "Journal posted"), true],
    [L("lpts.step_roz", "Roznamcha DR/CR posted"), true],
    [L("lpts.warehouse", "Loading / warehouse"), bill.warehouseDone],
  ];
  const stats: Array<[string, string]> = [
    [L("lpts.total", "Bill total"), bill.total],
    [L("lpts.paid", "Paid"), bill.paid],
    [L("lpts.balance", "Balance"), bill.balance],
    [L("lpts.status", "Status"), bill.status],
  ];

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex flex-col bg-slate-100 text-slate-800 dark:bg-slate-950 dark:text-slate-100" dir={isRtl ? "rtl" : "ltr"} role="dialog" aria-modal="true" aria-label={L("lpts.title", "Bill transferred to ledger")} data-testid="lp-transfer-status">
      <header className="flex items-center justify-between gap-3 bg-emerald-600 px-5 py-3 text-white">
        <span className="flex items-center gap-2 text-base font-black"><CheckCircle2 className="h-6 w-6" />{L("lpts.title", "Bill transferred to ledger")}<span className="font-mono text-sm font-bold opacity-90" dir="ltr">{bill.billNo}</span></span>
        <button type="button" onClick={onClose} aria-label={L("lpts.back", "Back")}><X className="h-5 w-5" /></button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="shrink-0 border-b border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:w-72 lg:overflow-y-auto lg:border-b-0 lg:border-e">
          <div className="mb-4 flex flex-col items-center gap-2 text-center">
            <CheckCircle2 className="h-14 w-14 text-emerald-600" />
            <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">{L("lpts.msg_title", "Transfer completed")}</div>
            <p className="text-xs text-slate-500">{L("lpts.msg_text", "This bill is now in the ledger and Roznamcha.")}</p>
            <div className="text-[11px] text-slate-500">{bill.transferredAt}</div>
          </div>
          <ol className="space-y-2.5 text-xs">
            {steps.map(([label, done]) => (
              <li key={label} className="flex items-center gap-2">
                {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="h-4 w-4 shrink-0 text-slate-300" />}
                <span className={done ? "font-bold" : "text-slate-400"}>{label}</span>
              </li>
            ))}
          </ol>
        </aside>

        <main className="min-w-0 flex-1 space-y-4 p-4 lg:overflow-y-auto">
          <div className="grid gap-4 md:grid-cols-3">
            <Section title={L("lpts.s_bill", "Bill details")} rows={[
              [L("lpts.goods", "Goods"), bill.goods],
              [L("lpts.supplier", "Supplier"), bill.supplier],
              [L("lpts.qty", "Quantity"), bill.quantity],
              [L("lpts.date", "Transfer date"), bill.transferredAt],
            ]} />
            <Section title={L("lpts.s_accounts", "Accounts")} rows={[
              [L("lpts.dr", "Debit account (DR)"), bill.debit],
              [L("lpts.cr", "Credit account (CR)"), bill.credit],
              [L("lpts.journal", "Journal serial"), bill.journalNo],
            ]} />
            <Section title={L("lpts.s_serials", "Serial numbers")} rows={[
              [L("lpts.global_serial", "Global serial"), bill.globalSerial],
              [L("lpts.country_serial", "Country serial"), bill.countrySerial],
              [L("lpts.branch_serial", "Branch serial"), bill.branchSerial],
              [L("lpts.bill_serial", "Bill serial"), bill.billSerial],
            ]} />
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label} className={card}>
                <div className="text-[11px] font-semibold text-slate-500">{label}</div>
                <div className="mt-1 text-lg font-black" dir="auto">{value || "—"}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <LinesTable title={L("lpts.s_roz", "Roznamcha lines")} lines={bill.rozLines} />
            <LinesTable title={L("lpts.s_journal", "Journal lines")} lines={bill.journalLines} />
            <Section title={L("lpts.s_next", "Next steps")} rows={[
              [L("lpts.warehouse", "Loading / warehouse"), bill.warehouseDone ? L("lpts.wh_done", "Goods transferred to warehouse") : L("lpts.wh_pending", "Loading not done yet")],
              [L("lpts.balance", "Balance"), bill.balance],
            ]} />
          </div>
        </main>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <button type="button" data-testid="lp-transfer-back" onClick={onClose} className={`${action} border border-slate-300 dark:border-slate-700`}><ArrowLeft className="h-4 w-4" />{L("lpts.back", "Back")}</button>
        <button type="button" onClick={onVoucher} className={`${action} border border-slate-300 dark:border-slate-700`}><FileText className="h-4 w-4" />{L("lpts.voucher", "View Voucher")}</button>
        <button type="button" data-testid="lp-transfer-loading" onClick={onLoading} className={`${action} bg-blue-600 text-white`}><Truck className="h-4 w-4" />{L("lpts.loading", "Go to Loading")}</button>
        <button type="button" data-testid="lp-transfer-payment" onClick={onPayment} className={`${action} bg-emerald-600 text-white`}><Wallet className="h-4 w-4" />{L("lpts.payment", "Payment")}</button>
      </footer>
    </div>,
    document.body,
  );
}
