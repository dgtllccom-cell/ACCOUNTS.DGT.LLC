/**
 * Purchase Lane transfer payment rule, per LOADING (owner 26-Dec-2026): a loading may be transferred (Remaining, P/S journal, expenses)
 * once ITS OWN share of the bill is settled and posted: its value, less the advance allocated to it, less what was paid as Remaining
 * against it. The rest of the bill (goods not loaded yet, other loadings) does not hold it back. Same figures as the Remaining Payment
 * screen and the Confirm Stock rule (buildBillPayment), but only ledger-verified payments count.
 *
 * Pure: rows in, numbers out. Returns null when the bill is not an Advance / Endorsement bill or the loading carries no quantity — the
 * caller then keeps the whole-bill rule.
 */
import { originalLoadedQuantity } from "@/lib/purchases/loaded-quantity";
import { buildBillPayment, type BillPaymentRow, type LoadingRow } from "@/lib/services/purchase-loading-payment-service";
import { isLedgerPosted, verifiedPaid, type PaymentRowLike } from "@/lib/purchases/loaded-payable";

export type LanePaymentRow = PaymentRowLike & { applied_purchase_amount?: number | string | null };

export function loadingTransferPayment(input: {
  po: BillPaymentRow & { country_currency?: string | null };
  payments: LanePaymentRow[];
  loadings: LoadingRow[];
  loadingId: string;
  billNo: string;
}): { billNo: string; currency: string; total: number; paid: number } | null {
  const { po, payments, loadings, loadingId } = input;
  if (!loadings.some((l) => String(l.id) === String(loadingId) && originalLoadedQuantity(l) > 0)) return null;
  const currency = String(po.currency_code || po.purchase_currency || "USD").toUpperCase();
  const baseCcy = String(po.country_currency || po.base_currency || currency).toUpperCase();
  const rateToBase = currency === baseCcy ? 1 : Number(po.exchange_rate) > 0 ? Number(po.exchange_rate) : 1;
  // only payments really in the ledger count; the bill's own advance_paid / remaining_due columns are not trusted
  const advance = verifiedPaid(payments, currency, rateToBase).advanceFC;
  const remainingRows = payments.filter((p) => String(p.kind || "").toLowerCase() === "remaining" && isLedgerPosted(p));
  const bill = buildBillPayment({ ...po, base_currency: baseCcy, advance_paid: advance, remaining_due: null }, loadings, remainingRows as never);
  if (!bill.gated) return null;
  const st = bill.byLoading.get(String(loadingId));
  if (!st || !(st.valueFC > 0)) return null;
  const paid = Math.min(st.valueFC, st.advanceAllocFC + st.paidFC);
  return { billNo: input.billNo, currency, total: st.valueFC, paid: st.complete ? st.valueFC : paid };
}
