"use client";

/**
 * What each loading of a bill is worth, what was paid on it and what is left, for the loading history and the Loading Record Details
 * window (one source, so both show the same figures). Read only: the figures come from the Remaining Payment read.
 */
import { useEffect, useState } from "react";
import { loadingShareAmounts, type BillDetailMoney, type LoadingShareAmounts } from "./loading-bill-detail";

export type LoadingPay = Record<string, { value: number; advance: number; paid: number; outstanding: number }>;

export function useLoadingPay(billNo: string, again?: unknown): LoadingPay {
  const [pay, setPay] = useState<LoadingPay>({});
  useEffect(() => {
    if (!billNo) return;
    let off = false;
    void (async () => {
      try {
        const res = await fetch(`/api/erp/purchases/remaining-due?orderNo=${encodeURIComponent(billNo)}&includeSettled=1`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the API's loose JSON
        const bill = (json?.data?.bills ?? json?.bills ?? []).find((b: any) => b.billNo === billNo);
        if (!bill || off) return;
        const next: LoadingPay = {};
        for (const l of bill.loadings ?? []) next[String(l.id)] = { value: Number(l.value || 0), advance: Number(l.advanceAllocated || 0), paid: Number(l.paid || 0), outstanding: Number(l.outstanding || 0) };
        setPay(next);
      } catch { /* the quantity-share figures stay */ }
    })();
    return () => { off = true; };
  }, [billNo, again]);
  return pay;
}

/** Amounts of a set of containers: the quantity share, with Paid / Remaining taken from what was really paid against those loadings. */
export function loadingPaidAmounts(money: BillDetailMoney, pay: LoadingPay, ids: string[], qty: number): LoadingShareAmounts {
  const base = loadingShareAmounts(money, qty), parts = ids.map((id) => pay[id]);
  if (!parts.length || parts.some((x) => !x)) return base;
  const rate = money.rate || 1, paid = parts.reduce((n, x) => n + x.advance + x.paid, 0), remaining = parts.reduce((n, x) => n + x.outstanding, 0);
  return { ...base, paid, paidFinal: paid * rate, remaining, remainingFinal: remaining * rate };
}
