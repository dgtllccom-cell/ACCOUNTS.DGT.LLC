"use client";

import React from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CheckCircle2, FileText, Truck, Wallet, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";

export type TransferStatusBill = {
  billNo: string;
  transferredAt: string;
  journalNo: string;
  debit: string;
  credit: string;
  total: string;
  balance: string;
  warehouseDone: boolean;
};

/** Shows where a bill was transferred before anyone moves on to payment or loading. */
export function LocalPurchaseTransferStatus({ lang, bill, onClose, onPayment, onLoading, onVoucher }: { lang: string; bill: TransferStatusBill; onClose: () => void; onPayment: () => void; onLoading: () => void; onVoucher: () => void }) {
  const L = (key: string, fallback: string) => t(lang as never, key as never, fallback);
  const rows: Array<[string, string]> = [
    [L("lpts.date", "Transfer date"), bill.transferredAt],
    [L("lpts.journal", "Journal serial"), bill.journalNo],
    [L("lpts.dr", "Debit account (DR)"), bill.debit],
    [L("lpts.cr", "Credit account (CR)"), bill.credit],
    [L("lpts.total", "Bill total"), bill.total],
    [L("lpts.balance", "Balance"), bill.balance],
    [L("lpts.warehouse", "Loading / warehouse"), bill.warehouseDone ? L("lpts.wh_done", "Goods transferred to warehouse") : L("lpts.wh_pending", "Loading not done yet")],
  ];
  const action = "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold";

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={L("lpts.title", "Bill transferred to ledger")} data-testid="lp-transfer-status" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
        <header className="flex items-center justify-between gap-3 bg-emerald-600 px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-black"><CheckCircle2 className="h-5 w-5" />{L("lpts.title", "Bill transferred to ledger")}</span>
          <button type="button" onClick={onClose} aria-label={L("lpts.back", "Back")}><X className="h-4 w-4" /></button>
        </header>
        <div className="px-4 py-3">
          <div className="mb-2 font-mono text-sm font-black text-blue-600" dir="ltr">{bill.billNo}</div>
          <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-end font-bold" dir="auto">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
        <footer className="grid grid-cols-2 gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
          <button type="button" data-testid="lp-transfer-loading" onClick={onLoading} className={`${action} bg-blue-600 text-white`}><Truck className="h-4 w-4" />{L("lpts.loading", "Go to Loading")}</button>
          <button type="button" data-testid="lp-transfer-payment" onClick={onPayment} className={`${action} bg-emerald-600 text-white`}><Wallet className="h-4 w-4" />{L("lpts.payment", "Payment")}</button>
          <button type="button" onClick={onVoucher} className={`${action} border border-slate-300 dark:border-slate-700`}><FileText className="h-4 w-4" />{L("lpts.voucher", "View Voucher")}</button>
          <button type="button" data-testid="lp-transfer-back" onClick={onClose} className={`${action} border border-slate-300 dark:border-slate-700`}><ArrowLeft className="h-4 w-4" />{L("lpts.back", "Back")}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
