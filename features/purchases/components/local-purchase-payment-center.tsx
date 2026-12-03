"use client";

/** Local Purchase statement only, including older ?mode=entry links. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Building2, CircleAlert, CreditCard, Landmark, Package, Printer, Receipt, Scale, Truck, Wallet,
} from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";
import { fetchLocalPurchasePaymentStatement, openLocalPurchasePaymentStatement } from "@/lib/reports/local-purchase-payment-statement-sheet";

const RTL = ["ur", "ar", "fa", "ps"];
const n2 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
const dash = (v: unknown) => {
  const s = v == null ? "" : String(v).trim();
  return s || "—";
};
const money = (amount: number | null | undefined, currency: string) =>
  amount == null || !currency ? "—" : `${n2(amount)} ${currency}`;
function Kv({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,44%)_minmax(0,1fr)] gap-x-2 gap-y-1 text-[11.5px]">
      {rows.map(([k, v], i) => (
        <React.Fragment key={i}>
          <dt className="text-slate-500 dark:text-slate-400 font-semibold truncate">{k}</dt>
          <dd className="text-slate-900 dark:text-slate-100 font-bold text-end break-words">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function InfoCard({ title, icon, tone, children, testId }: { title: string; icon: React.ReactNode; tone: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900 min-w-0">
      <h3 className={cn("mb-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide", tone)}>
        {icon}
        <span className="truncate">{title}</span>
      </h3>
      {children}
    </section>
  );
}

export function PaymentStatementCards({ d, tr }: { d: LocalPurchasePaymentStatementData; tr: (k: string) => string }) {
  const s = d.statement;
  const cur = d.currency.purchase;
  return (
    <div className="space-y-3 min-w-0" data-testid="lpp-cards">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <InfoCard title={tr("Branch & User")} icon={<Building2 className="h-3.5 w-3.5" />} tone="text-blue-700 dark:text-blue-300" testId="lpp-card-branch">
          <Kv rows={[
            [tr("Country"), dash(d.location.country)],
            [tr("Branch"), dash([d.location.branch, d.location.city].filter(Boolean).join(" / "))],
            [tr("Created By"), dash(d.createdBy)],
            [tr("Bill Date"), dash(d.billDate)],
          ]} />
        </InfoCard>
        <InfoCard title={tr("Purchase Account (DR)")} icon={<Receipt className="h-3.5 w-3.5" />} tone="text-indigo-700 dark:text-indigo-300" testId="lpp-card-dr">
          <Kv rows={[
            [tr("Account Code"), <span key="c" className="font-mono">{dash(d.purchaseAccount.code)}</span>],
            [tr("Account Name"), dash(d.purchaseAccount.name)],
            [tr("Debit Serial"), <span key="s" className="font-mono">{dash(d.bookingSerials.debitLine || d.bookingSerials.debit)}</span>],
          ]} />
        </InfoCard>
        <InfoCard title={tr("Supplier Account (CR)")} icon={<Wallet className="h-3.5 w-3.5" />} tone="text-emerald-700 dark:text-emerald-300" testId="lpp-card-cr">
          <Kv rows={[
            [tr("Account Code"), <span key="c" className="font-mono">{dash(d.supplierAccount.code)}</span>],
            [tr("Account Name"), dash(d.supplierAccount.name || d.supplierName)],
            [tr("Credit Serial"), <span key="s" className="font-mono">{dash(d.bookingSerials.creditLine || d.bookingSerials.credit)}</span>],
          ]} />
        </InfoCard>
        <InfoCard title={tr("Payment Summary")} icon={<Scale className="h-3.5 w-3.5" />} tone="text-rose-700 dark:text-rose-300" testId="lpp-card-summary">
          <Kv rows={[
            [tr("Bill Amount"), money(s.total, cur)],
            [tr("Verified Linked Payments"), <span key="p">{money(s.paid, cur)}</span>],
            [tr("Balance from Linked Payments"), <span key="o" data-testid="lpp-linked-balance">{money(s.balance, cur)}</span>],
          ]} />
        </InfoCard>
      </div>

      <InfoCard title={tr("Goods Breakdown")} icon={<Package className="h-3.5 w-3.5" />} tone="text-slate-700 dark:text-slate-200" testId="lpp-goods">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full border-collapse text-[11.5px] whitespace-nowrap">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                <th className="px-2 py-1.5 text-start">#</th>
                <th className="px-2 py-1.5 text-start">{tr("Goods")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Qty / Unit")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Gross KG")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Net KG")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Rate")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {d.goods.map((g, i) => (
                <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1.5">{i + 1}</td>
                  <td className="px-2 py-1.5 font-bold">{dash(g.name)}{g.brand || g.size ? <span className="ms-1 font-normal text-slate-500">{[g.brand, g.size].filter(Boolean).join(" · ")}</span> : null}</td>
                  <td className="px-2 py-1.5 text-end">{n0(g.qty)} {g.unit || ""}</td>
                  <td className="px-2 py-1.5 text-end">{n0(g.grossKg)}</td>
                  <td className="px-2 py-1.5 text-end">{n0(g.netKg)}</td>
                  <td className="px-2 py-1.5 text-end">{n2(g.rate)}</td>
                  <td className="px-2 py-1.5 text-end font-bold">{n2(g.amount)} {cur}</td>
                </tr>
              ))}
              {d.charges.filter((c) => c.amount).map((c, i) => (
                <tr key={`c${i}`} className="border-t border-slate-100 dark:border-slate-800 text-slate-600">
                  <td />
                  <td className="px-2 py-1.5" colSpan={5}>{dash(c.name)}</td>
                  <td className="px-2 py-1.5 text-end">{n2(c.amount)} {cur}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 dark:border-slate-700 font-black">
                <td className="px-2 py-1.5 text-end" colSpan={6}>{tr("Bill Amount")}</td>
                <td className="px-2 py-1.5 text-end">{n2(s.total)} {cur}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </InfoCard>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <InfoCard title={tr("Transport & Logistics")} icon={<Truck className="h-3.5 w-3.5" />} tone="text-teal-700 dark:text-teal-300" testId="lpp-transport">
          <Kv rows={[
            [tr("Shipping Mode"), dash(d.transport.shippingMode)],
            [tr("Truck No"), dash(d.transport.truckNo)],
            [tr("Driver"), dash([d.transport.driverName, d.transport.driverPhone].filter(Boolean).join(" · "))],
            [tr("Route"), dash(d.transport.route)],
            [tr("Gross / Net KG"), `${n0(d.transport.totalGrossKg)} / ${n0(d.transport.totalNetKg)}`],
          ]} />
        </InfoCard>
        <InfoCard title={tr("Currency & Conversion")} icon={<Landmark className="h-3.5 w-3.5" />} tone="text-violet-700 dark:text-violet-300" testId="lpp-currency">
          <Kv rows={[
            [tr("Purchase Currency"), cur],
            [tr("Local Currency"), d.currency.local],
            [tr("Exchange Rate"), n0(d.currency.rate)],
            [tr("Purchase Amount"), money(d.currency.purchaseCost, cur)],
            [tr("Final Amount"), money(d.currency.finalCost, d.currency.local)],
          ]} />
        </InfoCard>
        <InfoCard title={tr("Credit / Payment & Balance")} icon={<CreditCard className="h-3.5 w-3.5" />} tone="text-amber-700 dark:text-amber-300" testId="lpp-terms">
          <Kv rows={[
            [tr("Payment Condition"), dash(d.terms.paymentMode)],
            [tr("Due Date"), dash(d.terms.dueDate)],
            [tr("Payments"), String(s.verifiedCount)],
          ]} />
        </InfoCard>
      </div>

      <InfoCard title={tr("Payment Ledger — Account Statement")} icon={<Receipt className="h-3.5 w-3.5" />} tone="text-slate-700 dark:text-slate-200" testId="lpp-ledger">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full border-collapse text-[11.5px] whitespace-nowrap">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                <th className="px-2 py-1.5 text-start">{tr("Date")}</th>
                <th className="px-2 py-1.5 text-start">{tr("Reference")}</th>
                <th className="px-2 py-1.5 text-start">{tr("Detail")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Debit (DR)")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Credit (CR)")}</th>
                <th className="px-2 py-1.5 text-end">{tr("Balance from Linked Payments")} ({cur})</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r) => (
                <tr key={r.key} data-kind={r.kind} className={cn("border-t border-slate-100 dark:border-slate-800", !r.counted && "text-slate-400")}>
                  <td className="px-2 py-1.5">{dash(r.date)}</td>
                  <td className="px-2 py-1.5 font-mono">{dash(r.reference)}</td>
                  <td className="px-2 py-1.5">
                    {r.kind === "bill" ? tr("Purchase Bill") : dash(r.detail)}
                    {!r.counted ? <span className="ms-1 text-[10px] font-bold">({tr("Not Counted")})</span> : null}
                  </td>
                  <td className="px-2 py-1.5 text-end text-blue-700 dark:text-blue-400">{r.debit ? `${n2(r.debit)} ${dash(r.currency)}` : ""}</td>
                  <td className="px-2 py-1.5 text-end text-emerald-700 dark:text-emerald-400">{r.credit ? n2(r.credit) : ""}</td>
                  <td className="px-2 py-1.5 text-end font-black">{n2(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </InfoCard>


    </div>
  );
}

export function LocalPurchasePaymentCenter({ id, mode, printedBy }: { id: string; mode: "view" | "entry"; printedBy?: string }) {
  const lang = useActiveLanguage() || "en";
  const tr = useCallback((k: string) => translateHeader(lang, k), [lang]);
  const isRtl = RTL.includes(lang);
  const [data, setData] = useState<LocalPurchasePaymentStatementData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setError("");
    fetchLocalPurchasePaymentStatement(id, lang)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [id, lang]);

  const print = useMemo(() => () => { if (data) openLocalPurchasePaymentStatement(data, { lang, printedBy }); }, [data, lang, printedBy]);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="mx-auto w-full max-w-[1500px] space-y-3 p-2 sm:p-4" data-testid="lpp-page" data-mode="view">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/dashboard/purchase/local-purchase" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {tr("Back to Register")}
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-black text-slate-900 dark:text-slate-50" data-testid="lpp-title">
            {tr("Payment Statement")} {data ? `— ${data.billNo}` : ""}
          </h1>
          {data ? <p className="truncate text-[11.5px] text-slate-500">{dash(data.supplierName || data.supplierAccount.name)} · {dash(data.contractNo)}</p> : null}
        </div>
        {data ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={print} data-testid="lpp-print" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <Printer className="h-4 w-4" /> {tr("Print")}
            </button>
          </div>
        ) : null}
      </div>

      <div role="status" data-testid="lpp-read-only" className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          {mode === "entry" ? <p className="font-bold">{tr("New payment entry is unavailable here until payment history is reconciled.")}</p> : null}
          <p>{tr("Payment history may be incomplete. Settlement not verified.")}</p>
        </div>
      </div>
      {error ? <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div> : null}
      {!data && !error ? <div className="p-8 text-center text-sm text-slate-500" data-testid="lpp-loading">{tr("Loading…")}</div> : null}
      {data ? <PaymentStatementCards d={data} tr={tr} /> : null}
    </div>
  );
}
