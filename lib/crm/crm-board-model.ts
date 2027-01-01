/** Pure helpers of the CRM first page: the payment route of a bill and totals that never mix currencies. */
import type { PaymentDueTrackingResult } from "@/lib/services/payment-due-tracking";

export type DueItem = PaymentDueTrackingResult & { id: string; side: "sale" | "purchase"; sourceType: "purchase_order" | "local_purchase" | "sales_order"; countryName?: string; branchName?: string; orderDate?: string };
export type Part = "advance" | "remaining" | "credit";
/** Which of the three payments the bill is waiting for (an endorsement is an advance, the final payment is the remaining one). */
export const duePart = (x: Pick<DueItem, "category">): Part => (x.category === "credit" ? "credit" : x.category === "advance" || x.category === "endorsement" ? "advance" : "remaining");
export function routeOf(x: Pick<DueItem, "category" | "isFullyPaid" | "amountPaid">): { key: Part; state: "done" | "now" | "next" }[] {
  const now = duePart(x);
  if (now === "credit") return [{ key: "credit", state: x.isFullyPaid ? "done" : "now" }];
  if (x.isFullyPaid) return [{ key: "advance", state: "done" }, { key: "remaining", state: "done" }];
  return now === "advance" ? [{ key: "advance", state: "now" }, { key: "remaining", state: "next" }] : [...(x.amountPaid > 0.005 ? [{ key: "advance" as const, state: "done" as const }] : []), { key: "remaining", state: "now" }];
}
export function totalsByCurrency(list: Pick<DueItem, "currency" | "outstandingBalance">[]): { currency: string; amount: number }[] {
  const out = new Map<string, number>();
  for (const x of list) out.set(x.currency, (out.get(x.currency) ?? 0) + x.outstandingBalance);
  return [...out].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 })).sort((a, b) => b.amount - a.amount);
}
