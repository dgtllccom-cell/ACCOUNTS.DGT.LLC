/**
 * Local Sales goods line math (owner spec, 2026-12-15):
 *   quantity (e.g. 100 Cartons) × gross / net KG per unit (taken from the lot) = total gross / net KG;
 *   the price is per unit (carton/bag…), per KG, per Ton or per a custom KG pack: total net KG ÷ that KG = the divided total;
 *   amount = divided total (or the quantity, for a per-unit price) × unit price, then freight, then tax.
 */
export type PriceBasis = "unit" | "kg" | "ton" | "custom";
export const PRICE_BASES: PriceBasis[] = ["unit", "kg", "ton", "custom"];

const num = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const round = (v: number, dp = 4) => Math.round(v * 10 ** dp) / 10 ** dp;

/** KG that one priced unit stands for (1 for KG, 1000 for Ton, the typed KG for custom); 0 for a per-unit price. */
export function basisDivisor(basis: PriceBasis | undefined | null, customKg?: number | null): number {
  if (basis === "kg") return 1;
  if (basis === "ton") return 1000;
  if (basis === "custom") return num(customKg) > 0 ? num(customKg) : 0;
  return 0;
}

/** Totals for a quantity from the per-unit weights. */
export function lineWeights(qty: number, grossPerUnit: number, netPerUnit: number) {
  return { grossKg: round(num(qty) * num(grossPerUnit)), netKg: round(num(qty) * num(netPerUnit)) };
}

/** The quantity the price is multiplied by: the quantity itself for a per-unit price, else total net KG ÷ the basis KG. */
export function billedQty(line: { qty: number; netKg: number; priceBasis?: PriceBasis | null; divisor?: number | null }): number {
  const basis = line.priceBasis || "unit";
  if (basis === "unit") return num(line.qty);
  const d = basisDivisor(basis, line.divisor);
  return d > 0 ? round(num(line.netKg) / d) : 0;
}

/** Per-unit KG of a lot: from its total KG and its quantity (0 when unknown). */
export function perUnit(totalKg: unknown, qty: unknown): number {
  const q = num(qty);
  return q > 0 && num(totalKg) > 0 ? round(num(totalKg) / q) : 0;
}
