"use client";

/**
 * Remaining Payment opened from a transferred Sales loading (owner 06-Dec-2026): "10 containers, 2 loaded → pay 2".
 * Shows that loading's quantity, value, share of the advance, what was already paid against it and what it still owes,
 * in the bill's approved receipt currency, with one button that puts exactly that amount into the receipt form.
 * Read-only; the payments API still checks the receipt against the amount due.
 */
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n/ui";

type Payable = { recordId: string; salesOrderNo: string; loadingNo: string; container: string; quantity: number; contractQuantity?: number;
  currency?: string; value?: number; advanceAllocated?: number; paid?: number; payable: number | null; reason?: string };

export function readLoadingPaymentParams(search: string) {
  const p = new URLSearchParams(search);
  const id = p.get("loadingRecordId") || "";
  return p.get("fromLoading") === "true" && /^[0-9a-f-]{36}$/i.test(id) ? id : "";
}

export function LoadingPayableBanner({ salesOrderNo, lang, onUse }: { salesOrderNo: string; lang: string; onUse: (amount: number, currency: string) => void }) {
  const tt = (k: string, fb: string) => t(lang, `sld.${k}` as never, fb);
  const [data, setData] = useState<Payable | null>(null);
  const [recordId] = useState(() => (typeof window === "undefined" ? "" : readLoadingPaymentParams(window.location.search)));
  useEffect(() => {
    if (!recordId) return;
    let live = true;
    fetch(`/api/erp/sales/loading/${recordId}/payable`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (live && j?.ok) setData(j.data as Payable); }).catch(() => {});
    return () => { live = false; };
  }, [recordId]);
  if (!recordId || !data || data.salesOrderNo !== salesOrderNo) return null;
  const n = (v?: number) => (v == null ? "–" : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return (
    <div data-testid="loading-payable-banner" className="mb-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
      <div className="font-black text-indigo-800 dark:text-indigo-200">{tt("pay_for_loading", "Payment for loading")} {data.loadingNo} · {data.container}</div>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-3" dir="ltr">
        <span>{tt("loaded", "Loaded")}: <b>{data.quantity}{data.contractQuantity ? ` / ${data.contractQuantity}` : ""}</b></span>
        <span>{tt("loading_value", "Loading value")}: <b>{n(data.value)} {data.currency}</b></span>
        <span>{tt("advance_share", "Advance share")}: <b>{n(data.advanceAllocated)}</b></span>
        <span>{tt("already_paid", "Already paid")}: <b>{n(data.paid)}</b></span>
        <span className="font-black text-rose-700">{tt("payable_now", "Payable now")}: {n(data.payable ?? undefined)} {data.currency}</span>
      </div>
      {data.payable != null && data.payable > 0 && data.currency ? (
        <button type="button" data-testid="loading-payable-use" className="mt-2 rounded-md bg-indigo-600 px-2.5 py-1 font-black text-white hover:bg-indigo-700" onClick={() => onUse(data.payable as number, data.currency as string)}>
          {tt("use_amount", "Use this amount")}
        </button>
      ) : <p className="mt-1 font-semibold text-slate-600">{data.payable === 0 ? tt("loading_settled", "This loading is already paid.") : tt("payable_unknown", "The amount for this loading could not be worked out; enter it manually.")}</p>}
    </div>
  );
}
