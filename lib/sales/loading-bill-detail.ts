/**
 * Sales Loading — one bill (detail view): the bill money and each loading's share, shaped for the shared one-bill design
 * (features/purchases/components/purchase-loading-bill-detail.tsx, `side="sale"`). Display only.
 *
 * Every figure comes from the existing read-only sales money picture (`LoadingFinance` from `orderLoadingFinance`, and
 * `loadingShare` for a loading's part). Nothing here posts, saves or adds a formula:
 *   Sale amount       = bill value (sale currency when the viewer may see FX, final below; else final only)
 *   Advance received  = fin.advance            · Remaining = fin.remaining (to receive)
 *   one loading       = loadingShare(fin, contract qty, loaded qty) — the same quantity basis as Purchase (loaded / bill qty).
 * No finance (no permission / no currency) → every amount is null and the screen shows "—".
 */
import type { LoadingShareAmounts } from "@/lib/purchases/loading-bill-detail";
import type { PdMoney } from "@/features/purchases/components/purchase-loading-bill-detail";
import { loadingShare, type LoadingFinance } from "@/lib/sales/loading-finance";

export type SaleDetailMoney = PdMoney & { fin: LoadingFinance | null; contractQty: number; fx: boolean };

const EMPTY_SHARE: LoadingShareAmounts = { purchase: null, final: null, advance: null, advanceFinal: null, paid: null, paidFinal: null, remaining: null, remainingFinal: null };

export function saleDetailMoney(fin: LoadingFinance | null | undefined, contractQty: number): SaleDetailMoney {
  const qty = Number(contractQty) || 0;
  if (!fin) {
    return { purchaseCurrency: "", finalCurrency: "", rateLabel: "—", total: null, final: null, paid: null, paidFinal: null, billRemaining: null, billRemainingFinal: null, single: true, fin: null, contractQty: qty, fx: false };
  }
  const fx = Boolean(fin.originalCurrency);
  if (!fx) {
    return {
      purchaseCurrency: fin.finalCurrency, finalCurrency: "", rateLabel: "—",
      total: fin.billFinal, final: null, paid: fin.advance, paidFinal: null, billRemaining: fin.remaining, billRemainingFinal: null,
      single: true, fin, contractQty: qty, fx,
    };
  }
  // the whole bill in the sale currency: the same conversion the page already uses (loadingShare at 100 %)
  const whole = loadingShare(fin, 1, 1);
  return {
    purchaseCurrency: fin.originalCurrency || "", finalCurrency: fin.finalCurrency,
    rateLabel: fin.rate != null ? `${fin.operator === "/" ? "÷" : "×"} ${fin.rate.toLocaleString("en-US", { maximumFractionDigits: 6 })}` : "—",
    total: fin.billOriginal, final: fin.billFinal,
    paid: whole?.advanceOriginal ?? null, paidFinal: fin.advance,
    billRemaining: whole?.remainingOriginal ?? null, billRemainingFinal: fin.remaining,
    fin, contractQty: qty, fx,
  };
}

/** One loading (or one container): its quantity share of the bill, from `loadingShare`. */
export function saleShareAmounts(money: SaleDetailMoney, qty: number): LoadingShareAmounts {
  const s = loadingShare(money.fin, money.contractQty, qty);
  if (!s) return EMPTY_SHARE;
  return money.fx
    ? { purchase: s.valueOriginal, final: s.value, advance: s.advanceOriginal, advanceFinal: s.advance, paid: s.advanceOriginal, paidFinal: s.advance, remaining: s.remainingOriginal, remainingFinal: s.remaining }
    : { purchase: s.value, final: null, advance: s.advance, advanceFinal: null, paid: s.advance, paidFinal: null, remaining: s.remaining, remainingFinal: null };
}

/** The container rows saved by one New Loading (same B/L, loading date and vessel) form one loading entry. */
export function saleEntryKey(r: { id: string; loading_date?: string | null; details?: Record<string, unknown> | null }) {
  const d = r.details || {};
  const bl = String(d.bl ?? "").trim();
  if (!bl) return `id:${r.id}`;
  return `bl:${bl}|${String(r.loading_date ?? "").slice(0, 10)}|${String(d.vessel ?? "").trim()}`;
}
