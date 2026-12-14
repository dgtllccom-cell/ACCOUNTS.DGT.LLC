/**
 * Money of one goods line, as the bill stores it. A price can be per KG, per 40 KG or per unit, and a bill can
 * convert to the local currency by multiplying or by dividing, so documents print the bill's own figures instead
 * of working them out again from weight and price.
 */

/** The unit the price is quoted per, proven against the bill's own line amount; empty when it cannot be proven. */
export function priceBasisLabel(line: { unitPrice?: number | null; netWeight?: number | null; quantity?: number | null; unit?: string | null; amount?: number | null; divideWeight?: number | null }): string {
  const price = Number(line.unitPrice) || 0;
  const amount = Number(line.amount) || 0;
  if (!price || !amount) return "";
  const matches = (units: number) => units > 0 && Math.abs(units * price - amount) <= Math.max(1, amount * 0.0005);
  const net = Number(line.netWeight) || 0;
  const per = Number(line.divideWeight) || 0;
  if (per > 1 && matches(net / per)) return `Per ${per} KG`;
  if (matches(net)) return "Per KG";
  if (matches(Number(line.quantity) || 0)) return `Per ${line.unit || "Unit"}`;
  return "";
}

/** Line value in the local currency: the bill's stored figure, else converted with its own rate and direction. */
export function localLineAmount(line: { amount?: number | null; localAmount?: number | null }, rate: number, rateDivides: boolean): number | null {
  if (Number(line.localAmount) > 0) return Number(line.localAmount);
  const amount = Number(line.amount) || 0;
  if (!amount || !(rate > 0)) return null;
  return rateDivides ? amount / rate : amount * rate;
}
