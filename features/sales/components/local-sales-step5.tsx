"use client";

/**
 * Local Sales — Step 5 "Posted & Next" (owner-approved design, 18 Dec 2026; same look as Local Purchase Step 5).
 * Read-only: the Business Roznamcha record comes from GET /api/erp/sales/orders/[id]/posting-history (database only).
 * Nothing here posts, changes the bill or moves stock; the buttons open the existing payment and delivery screens.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ChevronLeft, ClipboardCheck, ExternalLink, FileText, Loader2, Wallet } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { bkCardClass } from "@/components/booking/booking-ui";
// @ts-expect-error JSX view module
import * as shell from "@/features/sales/components/sales-booking-shell";

const { BookingStepFrame, SbkRows, SbkSection } = shell;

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

export function LocalSalesStep5({ lang, orderId, billNo, total, currency, conditionLabel, branchName, debitName, creditName, payHref, deliveryHref, deliveryLabel, lotReport, onBack, children }: {
  lang: string; orderId: string | null; billNo: string; total: number; currency: string; conditionLabel: string; branchName: string;
  debitName: string; creditName: string; payHref: string | null; deliveryHref: string | null; deliveryLabel: string;
  lotReport?: React.ReactNode; onBack?: () => void;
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
  const cell = "whitespace-nowrap border-e border-slate-300 px-2 py-2 align-middle last:border-e-0 dark:border-slate-700";
  const title = (icon: React.ReactNode, text: string, extra?: React.ReactNode) => (
    <h3 className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5 text-sm font-bold text-[#0b1f44] dark:border-slate-800 dark:text-slate-100">{icon}<span className="min-w-0 flex-1">{text}</span>{extra}</h3>
  );
  const serialRow = (tag: string, serial: string | null | undefined, name: string) => (
    <div className="flex items-start gap-2 py-1.5 text-xs">
      <span className="rounded-md bg-blue-700 px-1.5 py-0.5 text-[11px] font-bold text-white">{tag}</span>
      <div className="min-w-0 flex-1">
        {serial
          ? <Link href={`/dashboard/roznamcha/reports/business?search=${encodeURIComponent(serial)}` as any} className="inline-flex items-center gap-1 font-mono text-[13px] font-bold text-blue-700 dark:text-blue-300">{serial}<ExternalLink className="h-3 w-3" aria-hidden="true" /></Link>
          : <b>—</b>}
        <span className="block break-words text-[11px] text-slate-500"><bdi>{name}</bdi></span>
      </div>
    </div>
  );

  const left = (
    <>
      <div data-testid="ls-step5-status" className="space-y-3">
        <SbkSection icon={ClipboardCheck}>{s("lpw.s5_status", "Status")}</SbkSection>
        <p className={cn("text-[13px] font-bold", posted ? "text-emerald-700 dark:text-emerald-300" : error ? "text-rose-700" : "text-amber-800 dark:text-amber-200")}>
          {posted ? s("lpw.posted_ok", "Transferred and posted to Business Roznamcha.") : error ? s("lpw.history_error", "The posting history could not be loaded.") : data ? s("ls.s5_not_posted", "Not posted yet") : <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        </p>
        <SbkRows rows={[
          [s("ls.booking_no", "Booking no."), billNo], [s("lpw.s5_when", "When"), fmtDateTime(roz?.postedAt)], [s("lpw.s5_where", "Where"), branchName], [s("lpw.s5_by", "By"), roz?.userName],
          [s("lpw.total_amount", "Total Amount"), `${currency} ${fmtMoney(total)}`, { strong: true }],
        ]} />
      </div>
      <div data-testid="ls-step5-roz" className="space-y-2">
        <SbkSection icon={BookOpen}>{s("lpw.s5_voucher", "Business Roznamcha Voucher")}</SbkSection>
        <SbkRows rows={[[s("ls.voucher_no", "Voucher / Rojnamcha no."), roz?.voucherNo]]} />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {serialRow("DR", roz?.debitSerial, debitName)}
          {serialRow("CR", roz?.creditSerial, creditName)}
        </div>
      </div>
      <div data-testid="ls-step5-refs" className="space-y-3">
        <SbkSection icon={FileText}>{s("lpw.s5_refs", "Posting References")}</SbkSection>
        <SbkRows rows={[
          [s("lpw.s5_global_serial", "Global Serial"), roz?.superAdminSerial], [s("lpw.s5_country_serial", "Country Serial"), roz?.countrySerial], [s("lpw.s5_branch_serial", "Branch Serial"), roz?.branchSerial],
        ]} />
      </div>
      <div data-testid="ls-step5-next" className="space-y-2">
        <SbkSection icon={Wallet}>{s("lpw.s5_next", "What happens next")}</SbkSection>
        {([
          ["ls-step5-pay", s("ls.s5_payment", "Payment"), conditionLabel, payHref, s("ls.s5_receive_now", "Receive now"), true],
          ["ls-step5-delivery", s("ls.s5_delivery", "Delivery"), deliveryLabel, deliveryHref, s("ls.s5_open_delivery", "Open delivery"), false],
        ] as Array<[string, string, string, string | null, string, boolean]>).map(([testId, label, note, href, action, main]) => (
          <div key={testId} className="flex items-center gap-2">
            <div className="min-w-0 flex-1 text-xs"><b className="block">{label}</b><span className="text-slate-500">{note}</span></div>
            {href && (
              <Link href={href as any} data-testid={testId} className={cn("inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-bold", main ? "bg-blue-700 text-white hover:bg-blue-800" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")}>
                {action}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </div>
        ))}
        <p className="text-[11px] text-slate-500">{s("ls.s5_delivery_note", "Stock leaves through the delivery / goods issue, as today.")}</p>
      </div>
      {posted && <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{s("ls.posted_locked", "This booking is locked. Only a Super Admin can edit or delete it (which reverses and re-posts the ledger).")}</p>}
      {onBack && (
        <button type="button" data-testid="ls-back" onClick={onBack} className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back", "Back")}
        </button>
      )}
    </>
  );

  return (
    <div data-testid="ls-step5" data-posted={posted ? "1" : "0"}>
      <BookingStepFrame step={5} name={s("ls.step_posted", "Posted & Next")} lang={lang} left={<div className="-mt-3 space-y-3">{left}</div>} lotReport={lotReport}>
        {children}
        <section data-testid="ls-step5-voucher" className={bkCardClass}>
          {title(<BookOpen className="h-4 w-4 text-blue-700" aria-hidden="true" />, s("lpw.s5_voucher", "Business Roznamcha Voucher"), roz?.voucherNo ? <bdi className="font-mono text-xs">{roz.voucherNo}</bdi> : null)}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead className="border-b border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                <tr>
                  <th className={cn(cell, "text-start")}>{s("lpw.s5_serial", "Serial")}</th>
                  <th className={cn(cell, "text-start")}>{s("lpw.s5_account", "Account")}</th>
                  <th className={cn(cell, "text-start")}>{s("lpw.s5_narration", "Narration")}</th>
                  <th className={cn(cell, "text-end")}>{s("lpw.s5_debit", "Debit")} ({voucherCurrency})</th>
                  <th className={cn(cell, "text-end")}>{s("lpw.s5_credit", "Credit")} ({voucherCurrency})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 dark:divide-slate-700">
                {lines.length ? lines.map((l, i) => (
                  <tr key={i} data-testid="ls-step5-line" data-side={l.side}>
                    <td className={cn(cell, "font-mono text-blue-700 dark:text-blue-300")}>{l.serial || "—"}</td>
                    <td className={cell}><b className="block">{l.accountCode || "—"}</b><span className="text-[11px] text-slate-500">{l.accountName || ""}</span></td>
                    <td className={cn(cell, "whitespace-normal")}>{l.narration || "—"}</td>
                    <td dir="ltr" className={cn(cell, "text-end font-bold")}>{l.debit ? fmtMoney(l.debit) : "—"}</td>
                    <td dir="ltr" className={cn(cell, "text-end font-bold")}>{l.credit ? fmtMoney(l.credit) : "—"}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="px-3 py-3 text-center text-slate-500">{data || error ? s("lpw.s5_no_lines", "No voucher lines yet") : <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden="true" />}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {lines.length ? (
            <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-4 py-2 text-xs font-bold dark:border-slate-700">
              <span className={balanced ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700"}>{balanced ? s("lpw.s5_balanced", "Balanced") : s("lpw.s5_not_balanced", "Not balanced")}</span>
              <bdi>{fmtMoney(drTotal)} / {fmtMoney(crTotal)}</bdi>
            </p>
          ) : null}
        </section>
      </BookingStepFrame>
    </div>
  );
}
