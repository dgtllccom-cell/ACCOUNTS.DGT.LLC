"use client";

/**
 * Local Sales — Step 5 "Posted & Next" (owner-approved design, 18 Dec 2026; same look as Local Purchase Step 5).
 * Read-only: the Business Roznamcha record comes from GET /api/erp/sales/orders/[id]/posting-history (database only).
 * Nothing here posts, changes the bill or moves stock; the buttons open the existing payment and delivery screens.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Eye, Landmark, Loader2, Printer, ShieldCheck, Truck, Wallet } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { bkCardClass, bkHeaderClass } from "@/components/booking/booking-ui";

type History = {
  posted: boolean;
  salesOrderNo: string | null;
  roznamcha: null | {
    id: string; voucherNo: string | null; postedAt: string | null; userName: string | null;
    debitSerial: string | null; creditSerial: string | null; superAdminSerial: string | null; countrySerial: string | null; branchSerial: string | null;
  };
  voucherLines: Array<{ side: "debit" | "credit"; serial: string | null; accountCode: string | null; accountName: string | null; narration: string | null; debit: number; credit: number; currency: string | null }>;
};

const fmtMoney = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmtDateTime(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function LocalSalesStep5({ lang, orderId, billNo, total, currency, conditionLabel, branchName, debitName, creditName, payHref, deliveryHref, deliveryLabel, onPrint, onViewBill, registerHref, children }: {
  lang: string; orderId: string | null; billNo: string; total: number; currency: string; conditionLabel: string; branchName: string;
  debitName: string; creditName: string; payHref: string | null; deliveryHref: string | null; deliveryLabel: string;
  onPrint: () => void; onViewBill: () => void; registerHref: string;
  /** the bill itself (top cards + goods table) shown in the main column */ children?: React.ReactNode;
}) {
  const s = (key: string, fallback: string) => t(lang as any, key as any, fallback);
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    setError(false);
    fetch(`/api/erp/sales/orders/${encodeURIComponent(orderId)}/posting-history?lang=${encodeURIComponent(lang)}`, { cache: "no-store", credentials: "same-origin" })
      .then((r) => r.json())
      .then((j) => { if (alive) { if (j?.ok) setData(j.data); else setError(true); } })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [orderId, lang]);

  const roz = data?.roznamcha ?? null;
  const posted = Boolean(data?.posted);
  const lines = data?.voucherLines ?? [];
  const drTotal = lines.reduce((a, l) => a + (Number(l.debit) || 0), 0);
  const crTotal = lines.reduce((a, l) => a + (Number(l.credit) || 0), 0);
  const balanced = lines.length > 0 && Math.abs(drTotal - crTotal) < 0.005;
  const voucherCurrency = String(lines.find((l) => l.currency)?.currency || currency).toUpperCase();
  const side = cn(bkCardClass, "rounded-2xl");
  const sideHead = (small: string, big: React.ReactNode) => (
    <div className="border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
      <small className="block text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{small}</small>
      <b className="block text-[14px] text-[#0b1f44] dark:text-slate-100">{big}</b>
    </div>
  );
  const btn = "inline-flex h-10 min-w-[150px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]" data-testid="ls-step5" data-posted={posted ? "1" : "0"}>
      <aside className="space-y-3 xl:sticky xl:top-3">
        <section className={side} data-testid="ls-step5-status">
          {sideHead(s("lpw.s5_status", "Status"), <span className="flex items-center gap-1.5">{posted ? <CheckCircle2 className="h-4 w-4 text-blue-700" /> : <Clock className="h-4 w-4 text-amber-500" />}{posted ? s("ls.posted", "Posted") : s("ls.s5_not_posted", "Not posted yet")}</span>)}
          <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-2 px-4 py-3 text-[12.5px]">
            <dt className="text-slate-500">{s("lpw.s5_when", "When")}</dt><dd className="font-semibold">{fmtDateTime(roz?.postedAt) || "—"}</dd>
            <dt className="text-slate-500">{s("lpw.s5_where", "Where")}</dt><dd className="font-semibold">{branchName || "—"}</dd>
            <dt className="text-slate-500">{s("lpw.s5_by", "By")}</dt><dd className="font-semibold">{roz?.userName || "—"}</dd>
          </dl>
        </section>
        <section className={side} data-testid="ls-step5-roz">
          {sideHead(s("lpw.s5_voucher", "Business Roznamcha Voucher"), roz?.voucherNo || "—")}
          <div className="space-y-2 px-4 py-3">
            {([["DR", roz?.debitSerial, debitName], ["CR", roz?.creditSerial, creditName]] as const).map(([k, serial, name]) => (
              <div key={k} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800/40">
                <span className="rounded-md bg-blue-700 px-1.5 py-0.5 text-[10.5px] font-black text-white">{k}</span>
                <div className="min-w-0">
                  <b className="block font-mono text-[13px] text-blue-700 dark:text-blue-300">{serial || "—"}</b>
                  <small className="block truncate text-[11px] text-slate-500">{name || ""}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className={side} data-testid="ls-step5-history">
          {sideHead(s("lpw.s5_bill_history", "Bill History"), billNo || "—")}
          <ol className="space-y-2.5 px-4 py-3">
            {[
              { k: "booked", label: s("lpw.s5_booked", "Booked"), sub: billNo || null, done: true },
              { k: "posted", label: s("lpw.s5_posted_roz", "Posted to Business Roznamcha"), sub: [fmtDateTime(roz?.postedAt), [roz?.debitSerial, roz?.creditSerial].filter(Boolean).join(" / ")].filter(Boolean).join(" · ") || null, done: posted },
              { k: "pay", label: s("ls.s5_payment", "Payment"), sub: conditionLabel, done: false },
              { k: "deliver", label: s("ls.s5_delivery", "Delivery"), sub: deliveryLabel, done: false },
            ].map((h) => (
              <li key={h.k} className="flex gap-2" data-done={h.done ? "1" : "0"}>
                <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full border-2", h.done ? "border-blue-700 bg-blue-700" : "border-amber-500 bg-white dark:bg-slate-950")} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-slate-900 dark:text-white">{h.label}</div>
                  <div className="break-words text-[11px] text-slate-500">{h.sub || "—"}</div>
                </div>
              </li>
            ))}
          </ol>
          {posted ? (
            <p className="mx-4 mb-3 flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-700" /> {s("ls.posted_locked", "This booking is locked. Only a Super Admin can edit or delete it (which reverses and re-posts the ledger).")}
            </p>
          ) : null}
        </section>
      </aside>

      <div className="min-w-0 space-y-3">
        <div className={cn(bkCardClass, "flex flex-wrap items-center gap-3 px-4 py-3")}>
          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white", posted ? "bg-blue-700" : "bg-amber-500")}>
            {posted ? <CheckCircle2 className="h-5 w-5" /> : data || error ? <Clock className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold text-[#0b1f44] dark:text-white">
              {posted ? s("lpw.posted_ok", "Transferred and posted to Business Roznamcha.") : error ? s("lpw.history_error", "The posting history could not be loaded.") : s("ls.s5_not_posted", "Not posted yet")}
            </div>
            <div className="text-[11.5px] text-slate-500"><span className="font-mono font-bold">{billNo || "—"}</span>{roz?.postedAt ? <> · {fmtDateTime(roz.postedAt)}</> : null}</div>
          </div>
          <div className="text-end">
            <div className="text-[10.5px] font-bold uppercase text-slate-500">{s("lpw.total_amount", "Total Amount")}</div>
            <div dir="ltr" className="text-[20px] font-black tabular-nums text-[#0b1f44] dark:text-white">{currency} {fmtMoney(total)}</div>
            <span className="text-[11px] font-semibold text-slate-500">{conditionLabel}</span>
          </div>
        </div>

        {children}

        <section data-testid="ls-step5-voucher" className={bkCardClass}>
          <div className={cn(bkHeaderClass, "justify-between")}>
            <h3 className="text-sm font-bold">{s("lpw.s5_voucher", "Business Roznamcha Voucher")}</h3>
            {posted ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-700">{s("ls.posted", "Posted")}</span> : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-[12px]">
              <thead>
                <tr className="bg-slate-50 text-[10.5px] uppercase text-slate-500 dark:bg-slate-900">
                  <th className="px-3 py-2 text-start">{s("lpw.s5_serial", "Serial")}</th>
                  <th className="px-3 py-2 text-start">{s("lpw.s5_account", "Account")}</th>
                  <th className="px-3 py-2 text-start">{s("lpw.s5_narration", "Narration")}</th>
                  <th className="px-3 py-2 text-end">{s("lpw.s5_debit", "Debit")} ({voucherCurrency})</th>
                  <th className="px-3 py-2 text-end">{s("lpw.s5_credit", "Credit")} ({voucherCurrency})</th>
                </tr>
              </thead>
              <tbody>
                {lines.length ? lines.map((l, i) => (
                  <tr key={i} className="border-b border-slate-100 align-top dark:border-slate-800">
                    <td className="px-3 py-2 font-mono text-blue-700">{l.serial || "—"}</td>
                    <td className="px-3 py-2"><div className="font-bold">{l.accountCode || "—"}</div><div className="text-[11px] text-slate-500">{l.accountName || ""}</div></td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{l.narration || "—"}</td>
                    <td dir="ltr" className="px-3 py-2 text-end font-bold tabular-nums">{l.debit ? fmtMoney(l.debit) : "—"}</td>
                    <td dir="ltr" className="px-3 py-2 text-end font-bold tabular-nums">{l.credit ? fmtMoney(l.credit) : "—"}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="px-3 py-3 text-center text-slate-500">{data || error ? s("lpw.s5_no_lines", "No voucher lines yet") : <Loader2 className="mx-auto h-4 w-4 animate-spin" />}</td></tr>
                )}
              </tbody>
              {lines.length ? (
                <tfoot>
                  <tr className="bg-slate-50 font-black dark:bg-slate-900">
                    <td colSpan={3} className={cn("px-3 py-2", balanced ? "text-blue-700" : "text-rose-700")}>{balanced ? s("lpw.s5_balanced", "Balanced") : s("lpw.s5_not_balanced", "Not balanced")}</td>
                    <td dir="ltr" className="px-3 py-2 text-end tabular-nums">{fmtMoney(drTotal)}</td>
                    <td dir="ltr" className="px-3 py-2 text-end tabular-nums">{fmtMoney(crTotal)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <section className={bkCardClass} data-testid="ls-step5-refs">
            <div className={bkHeaderClass}><Landmark className="h-4 w-4 text-blue-700" /><h3 className="text-sm font-bold">{s("lpw.s5_refs", "Posting References")}</h3></div>
            <dl className="grid grid-cols-[minmax(0,44%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-4 py-3 text-[12.5px]">
              <dt className="text-slate-500">{s("lpw.s5_global_serial", "Global Serial")}</dt><dd className="font-mono font-semibold">{roz?.superAdminSerial || "—"}</dd>
              <dt className="text-slate-500">{s("lpw.s5_country_serial", "Country Serial")}</dt><dd className="font-mono font-semibold">{roz?.countrySerial || "—"}</dd>
              <dt className="text-slate-500">{s("lpw.s5_branch_serial", "Branch Serial")}</dt><dd className="font-mono font-semibold">{roz?.branchSerial || "—"}</dd>
              <dt className="text-slate-500">{s("lpw.roz_dr_serial", "Roznamcha DR Serial")}</dt><dd className="font-mono font-semibold text-blue-700">{roz?.debitSerial || "—"}</dd>
              <dt className="text-slate-500">{s("lpw.roz_cr_serial", "Roznamcha CR Serial")}</dt><dd className="font-mono font-semibold text-blue-700">{roz?.creditSerial || "—"}</dd>
            </dl>
          </section>
          <section className={bkCardClass} data-testid="ls-step5-next">
            <div className={bkHeaderClass}><ArrowRight className="h-4 w-4 text-blue-700 rtl:rotate-180" /><h3 className="text-sm font-bold">{s("lpw.s5_next", "What happens next")}</h3></div>
            <div className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
                <Wallet className="h-4 w-4 shrink-0 text-blue-700" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-bold">{s("ls.s5_receive", "Receive payment")} — <span dir="ltr">{currency} {fmtMoney(total)}</span></div>
                  <div className="text-[11px] text-slate-500">{conditionLabel}</div>
                </div>
                {payHref ? (
                  <Link href={payHref as any} data-testid="ls-step5-pay" className="inline-flex h-9 items-center gap-1 rounded-xl bg-blue-700 px-3 text-[12.5px] font-bold text-white hover:bg-blue-800">
                    {s("ls.s5_receive_now", "Receive now")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </Link>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
                <Truck className="h-4 w-4 shrink-0 text-blue-700" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-bold">{s("ls.s5_delivery", "Delivery")} — {deliveryLabel}</div>
                  <div className="text-[11px] text-slate-500">{s("ls.s5_delivery_note", "Stock leaves through the delivery / goods issue, as today.")}</div>
                </div>
                {deliveryHref ? (
                  <Link href={deliveryHref as any} data-testid="ls-step5-delivery" className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-300 px-3 text-[12.5px] font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200">
                    {s("ls.s5_open_delivery", "Open delivery")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </Link>
                ) : null}
              </div>
            </div>
          </section>
        </div>

        <div className={cn(bkCardClass, "flex flex-wrap items-center justify-end gap-2 p-2")}>
          <button type="button" onClick={onPrint} data-testid="ls-step5-print" className={btn}><Printer className="h-4 w-4" /> {s("lpw.print_pdf", "Print / PDF")}</button>
          <button type="button" onClick={onViewBill} data-testid="ls-step5-view" className={btn}><Eye className="h-4 w-4" /> {s("ls.view_bill_a4", "View Bill (A4)")}</button>
          <a href={registerHref} data-testid="ls-step5-register" className="inline-flex h-10 min-w-[150px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-[13px] font-bold text-white hover:bg-blue-800">
            {s("lpw.s5_back_register", "Back to register")}
          </a>
        </div>
      </div>
    </div>
  );
}
