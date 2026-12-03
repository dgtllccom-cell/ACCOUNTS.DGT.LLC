"use client";

/**
 * Local Purchase — payment center for ONE bill (owner design, Dec 2026).
 *   mode "view"  → full payment details: account cards, goods, transport / currency / terms, payment ledger, final settlement.
 *   mode "entry" → the same cards on the right, a LEDGER ACCOUNTS panel on the left with "+ New Payment Entry",
 *                  DR = CR check, transfer report and transfer history.
 * The "+ New Payment Entry" popup posts through the existing payment API (POST /api/erp/purchases/orders/[id]/payments), which
 * writes purchase_order_payments + the Roznamcha voucher and enforces the bill's payment condition and outstanding balance.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Building2, CheckCircle2, CircleAlert, CreditCard, Eye, Landmark, MapPin, Package, Plus, Printer, Receipt, Scale, Truck, Wallet,
} from "lucide-react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import { SimpleModal } from "@/components/ui/simple-modal";
import { SearchSelect } from "@/components/ui/search-select";
import { countsForCurrency, type LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";
import { comparePurchasePaymentToLimit } from "@/lib/purchases/payment-precision";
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
const today = () => new Date().toISOString().slice(0, 10);

export const LP_PAYMENT_PAGE = (id: string, mode: "view" | "entry") => `/dashboard/purchase/local-purchase/${id}/payment${mode === "entry" ? "?mode=entry" : ""}`;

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
            [tr("Bill Total"), money(s.total, cur)],
            [tr("Paid"), <span key="p" className="text-emerald-700 dark:text-emerald-400">{money(s.paid, cur)}</span>],
            [tr("Outstanding"), <span key="o" data-testid="lpp-outstanding" className={s.settled ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>{money(s.balance, cur)}</span>],
          ]} />
          <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" role="progressbar" aria-valuenow={s.progress} aria-valuemin={0} aria-valuemax={100}>
            <div className={cn("h-2 rounded-full", s.settled ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${s.progress}%` }} />
          </div>
          <div className="mt-1 text-[10.5px] font-bold text-slate-500">{s.progress}% {tr("Paid")}</div>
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
                <td className="px-2 py-1.5 text-end" colSpan={6}>{tr("Bill Total")}</td>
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
            [tr("Outstanding"), money(s.balance, cur)],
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
                <th className="px-2 py-1.5 text-end">{tr("Balance")} ({cur})</th>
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

      <div
        data-testid="lpp-settlement"
        data-settled={s.settled ? "1" : "0"}
        className={cn(
          "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-black",
          s.settled
            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
        )}
      >
        {s.settled ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <CircleAlert className="h-4 w-4 shrink-0" />}
        <span>{tr("Final Settlement Report")}:</span>
        <span>{s.settled ? tr("Settled") : `${tr("Not Settled")} — ${tr("Outstanding")} ${money(s.balance, cur)}`}</span>
      </div>
    </div>
  );
}

function LedgerAccountsPanel({ d, tr, onNew }: { d: LocalPurchasePaymentStatementData; tr: (k: string) => string; onNew: () => void }) {
  const s = d.statement;
  const cur = d.currency.purchase;
  const verified = d.payments.filter((p) => countsForCurrency(p, cur));
  const creditSources = Array.from(new Set(verified.map((p) => p.creditAccount).filter(Boolean))) as string[];
  return (
    <aside className="space-y-3 min-w-0" data-testid="lpp-ledger-panel">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">{tr("Ledger Accounts")}</h3>
        {s.settled ? (
          <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> {tr("Settled")}
          </div>
        ) : (
          <button
            type="button"
            onClick={onNew}
            disabled={!(d.paymentEntryLimit !== null && d.paymentEntryLimit > 0)}
            data-testid="lpp-new-payment"
            className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white hover:bg-blue-700 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Plus className="h-4 w-4" /> {tr("New Payment Entry")}
          </button>
        )}
        <div className="space-y-2">
          <Kv rows={[[tr("Payable"), money(d.paymentEntryLimit, cur)]]} />
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-2 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-300">{tr("Debit (DR)")}</div>
            <div className="text-xs font-bold break-words">{dash([d.supplierAccount.code, d.supplierAccount.name || d.supplierName].filter(Boolean).join(" — "))}</div>
            <div className="font-mono text-sm font-black">{money(s.paid, cur)}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">{tr("Credit (CR)")}</div>
            <div className="text-xs font-bold break-words">{creditSources.length ? creditSources.join(", ") : tr("Cash / Bank")}</div>
            <div className="font-mono text-sm font-black">{money(s.paid, cur)}</div>
          </div>
          <div data-testid="lpp-drcr" className="rounded-lg bg-slate-100 px-2 py-1.5 text-center text-[11px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            DR {n2(s.paid)} = CR {n2(s.paid)} ✓
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900" data-testid="lpp-transfer-report">
        <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">{tr("Transfer Report")}</h3>
        <Kv rows={[
          [tr("Bill Total"), money(s.total, cur)],
          [tr("Paid"), `${n2(s.paid)} ${cur}`],
          [tr("Outstanding"), money(s.balance, cur)],
          [tr("Payments"), String(s.verifiedCount)],
        ]} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900" data-testid="lpp-transfer-history">
        <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">{tr("Transfer History")}</h3>
        {d.payments.length === 0 ? (
          <p className="text-xs text-slate-500">{tr("No payments yet")}</p>
        ) : (
          <ol className="space-y-1.5">
            {[...d.payments].reverse().map((p) => (
              <li key={p.id} className="rounded-lg border border-slate-100 px-2 py-1.5 text-[11px] dark:border-slate-800">
                <div className="flex justify-between gap-2 font-bold">
                  <span className="font-mono truncate">{dash(p.roznamchaSerial || p.referenceNo)}</span>
                  <span className="font-mono shrink-0">{n2(p.amount)} {p.currency || cur}</span>
                </div>
                <div className="flex justify-between gap-2 text-slate-500">
                  <span className="truncate">{dash(p.entryDate)} · {dash(p.createdBy)}</span>
                  <span className={cn("shrink-0 font-bold", p.verified ? "text-emerald-600" : "text-amber-600")}>{tr(p.verified ? "Posted" : "Pending")}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}

type LedgerOption = { id: string; code: string; name: string; currency: string; balance: number };

function NewPaymentEntryDialog({
  d, tr, lang, onClose, onPosted,
}: { d: LocalPurchasePaymentStatementData; tr: (k: string) => string; lang: string; onClose: () => void; onPosted: (msg: string) => void }) {
  const cur = d.currency.purchase;
  const limit = d.paymentEntryLimit;
  const outstanding = d.statement.balance;
  const [ledgers, setLedgers] = useState<LedgerOption[]>([]);
  const [ledgerError, setLedgerError] = useState("");
  const [method, setMethod] = useState("Cash");
  const [creditLedgerId, setCreditLedgerId] = useState("");
  const creditLedgerIdRef = useRef("");
  creditLedgerIdRef.current = creditLedgerId;
  const [amount, setAmount] = useState(limit !== null && limit > 0 ? String(limit) : "");
  const [entryDate, setEntryDate] = useState(today());
  const [bankName, setBankName] = useState("");
  const [refNo, setRefNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const keyRef = useRef("");

  const [accountQuery, setAccountQuery] = useState("");
  const [accountsLoading, setAccountsLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setAccountsLoading(true);
      try {
        const res = await fetch(`/api/erp/purchases/local-purchase/${d.id}/payment-accounts?lang=${encodeURIComponent(lang)}&q=${encodeURIComponent(accountQuery)}`, { credentials: "same-origin", cache: "no-store" });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.data) throw new Error(body?.error?.message || `HTTP ${res.status}`);
        if (cancelled) return;
        setLedgerError("");
        // keep the chosen account in the list while a new search narrows it
        setLedgers((prev) => {
          const next: LedgerOption[] = (body.data.accounts || []).map((l: any) => ({ id: String(l.id), code: String(l.code || ""), name: String(l.name || ""), currency: String(l.currency || ""), balance: Number(l.balance || 0) }));
          const chosen = prev.find((l) => l.id === creditLedgerIdRef.current);
          return chosen && !next.some((l) => l.id === chosen.id) ? [chosen, ...next] : next;
        });
      } catch (e) {
        if (!cancelled) setLedgerError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setAccountsLoading(false);
      }
    }, accountQuery ? 300 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [d.id, lang, accountQuery]);

  const credit = ledgers.find((l) => l.id === creditLedgerId) || null;
  const amt = Number(amount);
  const after = outstanding === null ? null : Math.max(0, outstanding - (Number.isFinite(amt) ? amt : 0));
  const isBank = method !== "Cash";
  const kindLabel = d.nextKind === "credit" ? "Credit Payment" : d.nextKind === "advance" ? "Advance Payment" : "Remaining Payment";

  const submit = async () => {
    setError("");
    if (!creditLedgerId) return setError(tr("Select the Credit account (Cash / Bank)."));
    if (!(amt > 0) || Math.round(amt * 100) / 100 !== amt) return setError(tr("Enter an amount greater than zero."));
    if (limit === null || comparePurchasePaymentToLimit(amt, limit) !== "allowed") return setError(`${tr("Amount is more than the outstanding balance")} (${money(limit, cur)}).`);
    if (isBank && !bankName.trim() && !refNo.trim()) return setError(tr("Enter the bank name or reference number."));
    if (!d.supplierAccount.ledgerId && !d.supplierAccount.accountId) return setError(tr("This bill has no supplier account. Post the bill first."));
    setSaving(true);
    if (!keyRef.current) keyRef.current = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const payload = {
        kind: d.nextKind,
        entryDate,
        amount: Math.round(amt * 100) / 100,
        currencyCode: cur,
        exchangeRate: d.currency.rate || 1,
        debitLedgerId: d.supplierAccount.ledgerId || d.supplierAccount.accountId,
        debitLedgerCode: d.supplierAccount.code || undefined,
        creditLedgerId,
        creditLedgerCode: credit?.code || undefined,
        doubleEntry: {
          debitCode: d.supplierAccount.code, debitName: d.supplierAccount.name || d.supplierName,
          creditCode: credit?.code, creditName: credit?.name,
        },
        referenceNo: refNo.trim() || undefined,
        narration: remarks.trim() || `Payment for Local Purchase ${d.billNo}`,
        typeDetails: { method, bankName: bankName.trim() || undefined, refNo: refNo.trim() || undefined, condition: kindLabel, source: "local_purchase_payment_center" },
        countryId: d.location.countryId,
        countryBranchId: d.location.countryBranchId,
        cityBranchId: d.location.cityBranchId || d.location.countryBranchId,
      };
      const res = await fetch(`/api/erp/purchases/orders/${d.id}/payments`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", "X-Idempotency-Key": keyRef.current },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false) throw new Error(body?.error?.message ?? body?.message ?? `HTTP ${res.status}`);
      keyRef.current = "";
      const serial = [body.data?.serialNumber, body.data?.branchSerialNumber].filter(Boolean).join(" | ");
      onPosted(`${tr("Payment posted to Roznamcha")}${serial ? ` — ${serial}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const inp = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950";
  const lbl = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300";
  const sec = "rounded-xl border border-slate-200 p-3 dark:border-slate-800";
  const secT = "mb-2 text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200";

  return (
    <SimpleModal title={`${tr("New Payment Entry")} — ${d.billNo}`} onClose={onClose} maxWidth="max-w-5xl">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_260px] gap-3" data-testid="lpp-new-payment-dialog">
        <div className="space-y-3 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={sec}>
              <div className={secT}>{tr("Entry Scope & Branch")}</div>
              <Kv rows={[[tr("Country"), dash(d.location.country)], [tr("Branch"), dash([d.location.branch, d.location.city].filter(Boolean).join(" / "))]]} />
            </div>
            <div className={sec}>
              <div className={secT}>{tr("Category & Entry Setup")}</div>
              <Kv rows={[[tr("Category"), tr("Purchase Payment")], [tr("Payment Type"), tr(kindLabel)]]} />
              <label className={cn(lbl, "mt-2")} htmlFor="lpp-method">{tr("Payment Method")}</label>
              <select id="lpp-method" data-testid="lpp-method" className={inp} value={method} onChange={(e) => setMethod(e.target.value)}>
                {["Cash", "Bank Transfer", "Cheque", "Hawala"].map((m) => <option key={m} value={m}>{tr(m)}</option>)}
              </select>
            </div>
          </div>

          <div className={sec}>
            <div className={secT}>{tr("Account Selection")}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className={lbl}>{tr("Debit (DR)")} — {tr("Supplier Account")}</span>
                <div className="flex h-9 items-center rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-sm font-bold text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200 truncate">
                  {dash([d.supplierAccount.code, d.supplierAccount.name || d.supplierName].filter(Boolean).join(" — "))}
                </div>
              </div>
              <div data-testid="lpp-credit-account">
                <span className={lbl}>{tr("Credit (CR)")} — {tr("Cash / Bank")}</span>
                <SearchSelect
                  value={creditLedgerId}
                  onValueChange={setCreditLedgerId}
                  onSearchValueChange={setAccountQuery}
                  loading={accountsLoading}
                  placeholder={tr("Select account")}
                  options={ledgers.map((l) => ({ value: l.id, label: `${l.code} — ${l.name}${l.currency ? ` (${l.currency})` : ""}` }))}
                />
                {ledgerError ? <p className="mt-1 text-[11px] text-rose-600">{ledgerError}</p> : null}
              </div>
            </div>
          </div>

          {isBank ? (
            <div className={sec} data-testid="lpp-bank">
              <div className={secT}>{tr("Bank Details")}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={lbl} htmlFor="lpp-bank-name">{tr("Bank Name")}</label><input id="lpp-bank-name" className={inp} value={bankName} onChange={(e) => setBankName(e.target.value)} /></div>
                <div><label className={lbl} htmlFor="lpp-ref">{tr("Cheque / Reference No")}</label><input id="lpp-ref" className={inp} value={refNo} onChange={(e) => setRefNo(e.target.value)} /></div>
              </div>
            </div>
          ) : null}

          <div className={sec}>
            <div className={secT}>{tr("Amount & Posting")}</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className={lbl} htmlFor="lpp-amount">{tr("Amount")} ({cur})</label>
                <input id="lpp-amount" data-testid="lpp-amount" type="number" inputMode="decimal" min="0" step="0.01" max={limit ?? undefined} className={cn(inp, "font-mono")} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <div><label className={lbl} htmlFor="lpp-date">{tr("Date")}</label>
                <input id="lpp-date" type="date" className={inp} value={entryDate} onChange={(e) => setEntryDate(e.target.value)} /></div>
              {!isBank ? (
                <div><label className={lbl} htmlFor="lpp-ref2">{tr("Reference No")}</label><input id="lpp-ref2" className={inp} value={refNo} onChange={(e) => setRefNo(e.target.value)} /></div>
              ) : null}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11.5px] font-bold">
              <div className="rounded-lg bg-blue-50 px-2 py-1.5 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">DR {n2(amt || 0)} {cur}</div>
              <div className="rounded-lg bg-emerald-50 px-2 py-1.5 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">CR {n2(amt || 0)} {cur}</div>
            </div>
          </div>

          <div className={sec}>
            <label className={secT + " block"} htmlFor="lpp-remarks">{tr("Remarks")}</label>
            <textarea id="lpp-remarks" rows={2} className={cn(inp, "h-auto py-2")} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={`${tr("Payment for")} ${d.billNo}`} />
          </div>

          {error ? <p role="alert" data-testid="lpp-error" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-bold dark:border-slate-700">{tr("Cancel")}</button>
            <button type="button" onClick={() => void submit()} disabled={saving} data-testid="lpp-save" className="h-9 rounded-lg bg-blue-600 px-4 text-xs font-black text-white hover:bg-blue-700 disabled:opacity-60">
              {saving ? tr("Saving…") : tr("Save to Roznamcha")}
            </button>
          </div>
        </div>

        <div className="space-y-3 min-w-0">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
            <div className={secT}>{tr("Selected Account Details")}</div>
            <Kv rows={[[tr("Account Code"), dash(credit?.code)], [tr("Account Name"), dash(credit?.name)], [tr("Currency"), dash(credit?.currency)], [tr("Balance"), credit ? n2(credit.balance) : "—"]]} />
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
            <div className={cn(secT, "flex items-center gap-1")}><MapPin className="h-3.5 w-3.5" />{tr("Location Details")}</div>
            <Kv rows={[[tr("Country"), dash(d.location.country)], [tr("Branch"), dash(d.location.branch)], [tr("City"), dash(d.location.city)]]} />
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50" data-testid="lpp-snapshot">
            <div className={secT}>{tr("Financial Snapshot")}</div>
            <Kv rows={[
              [tr("Bill Total"), money(d.statement.total, cur)],
              [tr("Paid"), money(d.statement.paid, cur)],
              [tr("Outstanding"), money(outstanding, cur)],
              [tr("Payable"), <span key="limit" data-testid="lpp-payment-limit">{money(limit, cur)}</span>],
              [tr("After This Payment"), <span key="a" className={after !== null && after <= 0.01 ? "text-emerald-700" : "text-rose-700"}>{money(after, cur)}</span>],
            ]} />
          </div>
        </div>
      </div>
    </SimpleModal>
  );
}

export function LocalPurchasePaymentCenter({ id, mode, printedBy }: { id: string; mode: "view" | "entry"; printedBy?: string }) {
  const lang = useActiveLanguage() || "en";
  const tr = useCallback((k: string) => translateHeader(lang, k), [lang]);
  const isRtl = RTL.includes(lang);
  const [data, setData] = useState<LocalPurchasePaymentStatementData | null>(null);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError("");
    fetchLocalPurchasePaymentStatement(id, lang)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [id, lang, tick]);

  const print = useMemo(() => () => { if (data) openLocalPurchasePaymentStatement(data, { lang, printedBy }); }, [data, lang, printedBy]);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="mx-auto w-full max-w-[1500px] space-y-3 p-2 sm:p-4" data-testid="lpp-page" data-mode={mode}>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/dashboard/purchase/local-purchase" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {tr("Back to Register")}
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-black text-slate-900 dark:text-slate-50" data-testid="lpp-title">
            {tr(mode === "entry" ? "Payment Entry / Transfer" : "Local Purchase Payment")} {data ? `— ${data.billNo}` : ""}
          </h1>
          {data ? <p className="truncate text-[11.5px] text-slate-500">{dash(data.supplierName || data.supplierAccount.name)} · {dash(data.contractNo)}</p> : null}
        </div>
        {data ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={print} data-testid="lpp-print" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <Printer className="h-4 w-4" /> {tr("Print")}
            </button>
            {mode === "view" ? (
              <Link href={LP_PAYMENT_PAGE(id, "entry")} data-testid="lpp-go-entry" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-black text-white hover:bg-blue-700">
                <Wallet className="h-4 w-4" /> {tr("Payment Entry / Transfer")}
              </Link>
            ) : (
              <Link href={LP_PAYMENT_PAGE(id, "view")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                <Eye className="h-4 w-4" /> {tr("View")}
              </Link>
            )}
          </div>
        ) : null}
      </div>

      {notice ? <div role="status" data-testid="lpp-notice" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</div> : null}
      {error ? <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div> : null}
      {!data && !error ? <div className="p-8 text-center text-sm text-slate-500" data-testid="lpp-loading">{tr("Loading…")}</div> : null}

      {data ? (
        mode === "entry" ? (
          <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-3 items-start">
            <LedgerAccountsPanel d={data} tr={tr} onNew={() => { setNotice(""); setDialogOpen(true); }} />
            <PaymentStatementCards d={data} tr={tr} />
          </div>
        ) : (
          <PaymentStatementCards d={data} tr={tr} />
        )
      ) : null}

      {dialogOpen && data ? (
        <NewPaymentEntryDialog
          d={data}
          tr={tr}
          lang={lang}
          onClose={() => setDialogOpen(false)}
          onPosted={(msg) => { setDialogOpen(false); setNotice(msg); setTick((n) => n + 1); }}
        />
      ) : null}
    </div>
  );
}
