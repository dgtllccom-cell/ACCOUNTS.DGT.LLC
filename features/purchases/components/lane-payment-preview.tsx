"use client";

import { useEffect, useId, useState } from "react";
import { Printer } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { DueBill } from "@/features/journal/components/remaining-due-bills";
import { finalCurrencyAmount } from "@/lib/purchases/final-currency";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";

type PreviewLoading = DueBill["loadings"][number] & {
  vehicleNo?: string | null; originText?: string | null; destinationText?: string | null;
  loadingLocation?: string | null; receivingLocation?: string | null; loadedAt?: string | null; receivedAt?: string | null;
};
type PreviewBill = Omit<DueBill, "loadings"> & {
  loadings: PreviewLoading[];
  paymentKnown?: boolean; purchaseAccount?: string; purchaseAccountNo?: string; salesAccount?: string; salesAccountNo?: string;
  totalContainers?: number; loadedContainers?: number; remainingContainers?: number;
  supplier?: string | null; manualBillNo?: string | null; destCountry?: string | null; condition?: string | null; advancePercent?: number;
};
/** The lane row itself — shown when the original bill cannot be read, so the left panel is never blank. */
export type PreviewLoad = {
  id: string; source_id?: string; source_type?: string; purchase_ref_no?: string;
  supplier_name?: string | null; goods_name?: string | null; loaded_quantity?: number | string | null; unit?: string | null;
  container_number?: string | null; vehicle_no?: string | null; origin_text?: string | null; destination_text?: string | null;
  country_name?: string | null; branch_name?: string | null; gross_weight?: number | string | null; net_weight?: number | string | null;
  loading_record_no?: string | null; loading_date?: string | null;
};
/** One bill saved from the transfer form (owner 23-Dec-2026): shown in the Transfer History card, 1 · 2 · 3 … */
export type TransferHistoryLine = { id: string; n: number; label: string; serial: string; date: string; pending: boolean; amount: string; kind?: string };
const nf = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qf = (v: unknown) => (Number(v) || 0).toLocaleString("en-US");

/** Why the verified payment review (needed for Remaining Payment) is not complete — specific, never a blank panel. */
export function previewProblems(loads: PreviewLoad[], bills: PreviewBill[]): Array<"bill" | "loading" | "rate"> {
  const out = new Set<"bill" | "loading" | "rate">();
  for (const l of loads) {
    const b = bills.find((x) => x.billNo === l.purchase_ref_no);
    if (!b) { out.add("bill"); continue; }
    if (!b.loadings.some((x) => x.id === l.source_id)) out.add("loading");
    if (finalCurrencyAmount(b.billTotal, b.currency, b.localCurrency, b.exchangeRate) == null) out.add("rate");
  }
  return [...out];
}

/** Read-only review of the original bill. Reuses Remaining's calculation, never posts a payment. */
export function LanePaymentPreview({ loads, lang, onReady, transferLines = [] }: { loads: PreviewLoad[]; lang: string; onReady: (ready: boolean) => void; transferLines?: TransferHistoryLine[] }) {
  const s = useErpScreen("rdue", lang);
  const printId = useId();
  const [bills, setBills] = useState<PreviewBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const loadKey = JSON.stringify(loads.map((l) => [l.id, l.source_id, l.source_type, l.purchase_ref_no]));
  useEffect(() => {
    let active = true;
    setLoading(true); setFailed(false); onReady(false);
    const selected = (JSON.parse(loadKey) as string[][]).map(([id, source_id, source_type, purchase_ref_no]) => ({ id, source_id, source_type, purchase_ref_no }));
    const urls = [...new Set(selected.map(l => l.source_type === "purchase_booking"
      ? `/api/erp/purchases/remaining-due?orderNo=${encodeURIComponent(l.purchase_ref_no || "")}&includeSettled=1&preview=1&lang=${lang}`
      : `/api/erp/purchases/lane/${encodeURIComponent(l.id)}/payment-preview?lang=${lang}`))];
    Promise.allSettled(urls.map(url => apiGet<{ bills: PreviewBill[] }>(url)))
      .then(results => {
        if (!active) return;
        const ok = results.filter((r): r is PromiseFulfilledResult<{ bills: PreviewBill[] }> => r.status === "fulfilled");
        setBills([...new Map(ok.flatMap(r => r.value?.bills ?? []).map(b => [b.id, b])).values()]);
        setFailed(ok.length === 0);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadKey, lang, retry, onReady]);

  const problems = loading || failed ? [] : previewProblems(loads, bills);
  const ready = !loading && !failed && problems.length === 0;
  const financialReady = ready && bills.every(b => b.paymentKnown !== false);
  useEffect(() => { onReady(financialReady); }, [financialReady, onReady]);
  if (loading) return <p role="status">{s.tGlobal("report.builder_loading", "Loading data...")}</p>;

  const reasonText: Record<string, string> = {
    bill: s.tGlobal("plane.reason_bill", "The original bill could not be read for this load (it may be outside your scope or cancelled)."),
    loading: s.tGlobal("plane.reason_loading", "This load is not yet a counted loading of the bill (its loaded quantity is 0). Enter the loaded quantity in Loading."),
    rate: s.tGlobal("plane.reason_rate", "The bill's country currency or exchange rate is missing."),
  };
  const warning = (failed || problems.length > 0) && (
    <div role="alert" data-testid="lane-preview-warning" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
      <p className="font-bold">{s.tGlobal("plane.preview_unavailable_short", "Remaining Payment needs a verified bill — other destinations can still be used.")}</p>
      <ul className="mt-1 list-disc ps-4">
        {(failed ? ["bill"] : problems).map((p) => <li key={p}>{reasonText[p]}</li>)}
      </ul>
      <button type="button" className="mt-2 rounded border border-amber-400 bg-white px-2.5 py-1 font-semibold dark:bg-transparent" onClick={() => setRetry(n => n + 1)}>{s.tGlobal("go.go_retry_loading", "Retry Loading")}</button>
    </div>
  );

  const box = (title: string, lines: Array<string | null | undefined>) => (
    <section key={title} className="rounded-lg bg-white p-3 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
      <h4 className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">{title}</h4>
      {lines.map((v, i) => <p key={i} dir="auto" className={i === 0 ? "text-xs font-semibold" : "text-[10px] text-slate-600 dark:text-slate-300"}>{v || "—"}</p>)}
    </section>
  );
  const kvLine = (label: string, value: string | null | undefined) => (value ? (
    <p className="mt-0.5 flex justify-between gap-2 text-[11px]"><span className="text-slate-500">{label}</span><b className="text-end" dir="auto">{value}</b></p>
  ) : null);
  const moneyTable = (b: PreviewBill, rows: [string, number | null][]) => <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><tr><th className="p-2 text-start">{s.tGlobal("plane.preview_detail", "Details")}</th><th className="p-2">{b.currency}</th><th className="p-2 font-black">{b.localCurrency}</th></tr></thead><tbody>{rows.map(([label, value]) => <tr key={label} className="border-b border-slate-200 dark:border-slate-700"><th className="p-2 text-start font-medium">{label}</th><td className="p-2 text-end tabular-nums" dir="ltr">{value == null ? "—" : nf(value)}</td><td className="p-2 text-end font-bold tabular-nums" dir="ltr">{value == null ? "—" : (finalCurrencyAmount(value, b.currency, b.localCurrency, b.exchangeRate) == null ? "—" : nf(finalCurrencyAmount(value, b.currency, b.localCurrency, b.exchangeRate)!))}</td></tr>)}</tbody></table></div>;

  // Loads whose bill could not be read are still shown from the journal row itself.
  const orphanLoads = loads.filter((l) => !bills.some((b) => b.billNo === l.purchase_ref_no));

  return <div className="space-y-4" dir={s.dir}>
    <div className="flex items-center justify-end">
      <button type="button" data-testid="lane-preview-print" onClick={() => printDomFragmentViaModal(printId, s.tGlobal("plane.preview_title", "Original Bill"), { lang, orientation: "portrait" })}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />{s.tGlobal("plane.print_bill", "Print bill")}
      </button>
    </div>
    {warning}
    <div id={printId} className="space-y-6">
    {bills.map(b => {
      const selected = b.loadings.filter(x => loads.some(l => l.source_id === x.id));
      // One level (owner rule): the bill's tiles and tables sit directly on the pane, no card around them.
      return <article key={b.id} className="border-b border-slate-200 pb-5 text-slate-900 last:border-b-0 dark:border-slate-700 dark:text-white">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-mono font-black" dir="ltr">{b.billNo}{b.manualBillNo ? <span className="ms-2 text-xs font-semibold text-slate-500">({b.manualBillNo})</span> : null}</h3>
          {b.condition && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-black uppercase text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">{b.condition}{b.advancePercent ? ` · ${b.advancePercent}%` : ""}</span>}
        </div>
        {b.paymentKnown === false && <p role="status" className="mb-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">{s.tGlobal("plane.payment_unverified", "Paid amounts cannot be verified from cash/bank postings. The entered advance is not treated as a payment.")}</p>}
        {!!b.totalContainers && <section className="mb-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800"><h4 className="mb-2 font-bold">{s.tGlobal("log.seg_containers", "Containers")}</h4><div className="grid grid-cols-3 gap-2">{[[s.t("col_total_qty", "Total qty"),b.totalContainers],[s.t("col_loaded_qty", "Loaded"),b.loadedContainers],[s.t("col_balance_qty", "Balance qty"),b.remainingContainers]].map(([label,v]) => <div key={String(label)}><span>{label}</span><strong className="block tabular-nums">{v ?? "—"}</strong></div>)}</div></section>}
        {/* Owner 23-Dec-2026: three cards (purchase · sales · transfer history), then the goods table, then the figures. */}
        <div className="mb-4 grid gap-2.5 md:grid-cols-3" data-testid="lane-preview-cards">
          <section className="rounded-xl border border-slate-200 border-t-4 border-t-indigo-600 bg-white p-3 text-xs dark:border-slate-700 dark:border-t-indigo-500 dark:bg-slate-900">
            <h4 className="mb-1 text-[11px] font-black text-indigo-800 dark:text-indigo-300">{s.tGlobal("purchase.card_purchase_account_details", "Purchase Account Details")}</h4>
            <p className="font-semibold" dir="auto">{b.purchaseAccount || "—"}</p>
            {b.purchaseAccountNo && <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">{b.purchaseAccountNo}</p>}
            {kvLine(s.tGlobal("plane.preview_supplier", "Supplier / Customer"), b.supplier)}
            {kvLine(s.tGlobal("plane.preview_branch", "Branch Details"), b.branch)}
            {kvLine(s.tGlobal("country", "Country"), [b.country, b.destCountry].filter(Boolean).join(" → "))}
          </section>
          <section className="rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 bg-white p-3 text-xs dark:border-slate-700 dark:border-t-emerald-500 dark:bg-slate-900">
            <h4 className="mb-1 text-[11px] font-black text-emerald-800 dark:text-emerald-300">{s.tGlobal("purchase.sales_account_short_title", "Sales Account")}</h4>
            <p className="font-semibold" dir="auto">{b.salesAccount || "—"}</p>
            {b.salesAccountNo && <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">{b.salesAccountNo}</p>}
            {kvLine(s.tGlobal("plane.col_goods", "Goods"), b.goods)}
            {kvLine(s.t("col_value", "Loaded goods value"), selected.length ? `${b.currency} ${nf(selected.reduce((t, l) => t + (Number(l.value) || 0), 0))}` : null)}
          </section>
          <section className="rounded-xl border border-slate-200 border-t-4 border-t-amber-500 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900" data-testid="lane-preview-transfer-history">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-black text-amber-800 dark:text-amber-300">{s.tGlobal("lptv.hist_title", "Transfer History")}</h4>
              {transferLines.length > 0 && <span className="text-[11px] font-black text-amber-800 dark:text-amber-300"><bdi>{transferLines.length}</bdi></span>}
            </div>
            {transferLines.length === 0
              ? <p className="text-slate-500">{s.tGlobal("plane.not_transferred_yet", "Not transferred yet.")}</p>
              : transferLines.map((l) => (
                <div key={l.id} className="flex gap-1.5 border-t border-slate-100 py-1 first:border-t-0 dark:border-slate-800">
                  <b className="shrink-0"><bdi>{l.n}</bdi> ·</b>
                  <div className="min-w-0">
                    <div className="font-bold">{l.label} {s.tGlobal("plane.exb_bill_word", "Expenses Bill")}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {l.serial ? <span className="font-mono" dir="ltr">{l.serial}</span> : <span className="font-semibold text-amber-700 dark:text-amber-300">{s.tGlobal("plane.exb_amount_pending", "Amount pending")}</span>}
                      {l.date ? <> · <span dir="ltr">{l.date}</span></> : null}
                    </div>
                  </div>
                </div>
              ))}
          </section>
        </div>
        <div className="mb-2 overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700" data-testid="lane-preview-goods">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="p-2 text-start">{s.tGlobal("plane.col_goods", "Goods")}</th>
                <th className="p-2 text-start">{s.tGlobal("plane.col_loading_ref", "Loading / Truck No.")}</th>
                <th className="p-2 text-end">{s.t("col_total_qty", "Total qty")}</th>
                <th className="p-2 text-end">{s.t("col_loaded_qty", "Loaded")}</th>
                <th className="p-2 text-end">{s.t("col_balance_qty", "Balance qty")}</th>
                <th className="p-2 text-end">{s.tGlobal("tl.gross_weight_kg", "Gross Weight (KG)")}</th>
                <th className="p-2 text-end">{s.t("col_net_kg", "Net weight (kg)")}</th>
                <th className="p-2 text-end">{b.currency}</th>
              </tr>
            </thead>
            <tbody>
              {(selected.length ? selected : [null]).map((l, i) => (
                <tr key={l?.id ?? i} className="border-t border-slate-200 dark:border-slate-700">
                  <td className="p-2 font-bold" dir="auto">{b.goods || "—"}</td>
                  <td className="p-2 font-mono" dir="ltr">{l ? [l.loadingNo, l.container, l.vehicleNo].filter(Boolean).join(" · ") || "—" : "—"}</td>
                  <td className="p-2 text-end tabular-nums" dir="ltr">{qf(b.totalQuantity)}</td>
                  <td className="p-2 text-end font-bold tabular-nums text-emerald-700 dark:text-emerald-400" dir="ltr">{qf(l ? l.quantity : b.loadedQuantity)}</td>
                  <td className="p-2 text-end tabular-nums" dir="ltr">{qf(b.balanceQuantity)}</td>
                  <td className="p-2 text-end tabular-nums" dir="ltr">{l?.grossWeightKg == null ? "—" : nf(l.grossWeightKg)}</td>
                  <td className="p-2 text-end tabular-nums" dir="ltr">{l ? nf(l.netWeightKg) : "—"}</td>
                  <td className="p-2 text-end font-bold tabular-nums" dir="ltr">{l ? nf(Number(l.value) || 0) : nf(b.billTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {selected.map((l) => (
          <p key={`r-${l.id}`} className="mb-1 text-[11px] text-slate-600 dark:text-slate-300">
            {s.tGlobal("plane.preview_route", "Loading → Receiving")}: <b dir="auto">{[l.originText || l.loadingLocation, l.destinationText || l.receivingLocation].map((v) => v || "—").join(" → ")}</b>
          </p>
        ))}
        <p className="mb-3 text-end text-xs" dir="ltr">{b.currency} × {b.exchangeRate || "—"} = {b.localCurrency || "—"}</p>
        <div className="grid gap-4 xl:grid-cols-2">
        <div>{moneyTable(b, [[s.t("col_bill_total", "Bill total"),b.billTotal],[s.t("col_advance", "Advance paid / required"),b.advancePaid],[s.t("col_total_paid", "Total paid"),b.totalPaid],[s.t("col_outstanding", "Outstanding"),b.outstanding]])}</div>
        {selected.map(l => <div key={l.id}>
          {moneyTable(b, [[s.t("col_value", "Loaded goods value"),l.value],[s.t("col_adv_alloc", "Advance allocated"),l.advanceAllocated],[s.t("col_paid_loading", "Paid"),l.paid],[s.t("col_payable", "Payable now"),l.outstanding]])}
        </div>)}
        </div>
      </article>;
    })}
    {orphanLoads.map((l) => (
      <article key={l.id} data-testid="lane-preview-row-fallback" className="border-b border-slate-200 pb-5 text-slate-900 last:border-b-0 dark:border-slate-700 dark:text-white">
        <h3 className="mb-3 font-mono font-black" dir="ltr">{l.purchase_ref_no || "—"}</h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {box(s.tGlobal("plane.preview_branch", "Branch Details"), [l.branch_name, l.country_name])}
          {box(s.tGlobal("plane.preview_supplier", "Supplier / Customer"), [l.supplier_name, l.goods_name])}
          {box(s.tGlobal("log.seg_containers", "Containers"), [[l.container_number, l.vehicle_no].filter(Boolean).join(" · "), [l.loading_record_no, l.loading_date].filter(Boolean).join(" · ")])}
          {box(s.tGlobal("plane.preview_route", "Loading → Receiving"), [[l.origin_text, l.destination_text].map((v) => v || "—").join(" → "), `${qf(l.loaded_quantity)} ${l.unit || ""} · ${qf(l.gross_weight)} / ${qf(l.net_weight)} kg`])}
        </div>
      </article>
    ))}
    </div>
  </div>;
}
