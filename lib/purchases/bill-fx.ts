import { paymentInPurchaseCurrency, type PaymentRowLike } from "./loaded-payable";
/** Some bills convert to the local currency by dividing by the rate (e.g. 10,597,500 PKR / 78.5 = 135,000 AED). */
export function billDividesByRate(goods: unknown, form: Record<string, any> | null | undefined): boolean {
  const first = Array.isArray(goods) ? (goods[0] as { op?: string } | undefined) : undefined;
  return ["/", "÷"].includes(String(first?.op || form?.operator || "").trim());
}

/** The single multiplier that turns a bill-currency amount into the local currency. */
export function billToLocalFactor(rate: number, goods: unknown, form: Record<string, any> | null | undefined): number {
  return billDividesByRate(goods, form) && rate > 0 ? 1 / rate : rate;
}

/**
 * One saved payment in the bill's currency and in the branch currency, for the screens. A payment row keeps its own rate already turned to
 * "branch units per bill unit" (1/78.3 for a ÷ 78.3 bill), so it must never go through billToLocalFactor again: that showed a payment of
 * PKR 7,830,000 (AED 100,000) as 1,277.14.
 */
export function paymentShownAmounts(row: PaymentRowLike, billCurrency: string, localCurrency: string, toLocal: number): { bill: number; local: number } {
  const code = (v: unknown) => String(v ?? "").trim().toUpperCase();
  const paid = code(row.currency_code || billCurrency), amount = Number(row.amount) || 0;
  const isLocal = paid === code(localCurrency);
  const bill = paymentInPurchaseCurrency(isLocal ? { ...row, base_currency_amount: amount } : row, billCurrency, toLocal);
  const saved = Number(row.base_currency_amount) || 0;
  return { bill, local: isLocal ? amount : saved || bill * toLocal };
}
