/**
 * "Divide" of a bill's goods lines: the net weight expressed in the pricing unit (owner 31-Dec-2026).
 * Example: 2,500 cartons × 10 kg net, priced per ton (D/Ton, divide weight 1000) → 25 MT.
 * Pure display helper; it never changes amounts.
 */
export type DivideLine = {
  divideType?: string | null;
  divideWeight?: number | string | null;
  netWeight?: number | string | null;
};

const UNIT_LABELS: Record<string, string> = {
  "D/TON": "MT",
  "D/MT": "MT",
  "D/KGS": "KG",
  "D/KG": "KG",
  "D/MAUND": "Maund",
  "D/LBS": "LB",
  "D/LB": "LB",
};

export function divideUnitLabel(divideType?: string | null): string {
  const raw = String(divideType ?? "").trim();
  if (!raw) return "";
  return UNIT_LABELS[raw.toUpperCase()] ?? raw.replace(/^D\//i, "");
}

/** Sum of net weight ÷ divide weight over the lines that share the first line's divide unit. */
export function divideSummary(lines: DivideLine[] | null | undefined): { qty: number; unit: string } | null {
  const list = Array.isArray(lines) ? lines : [];
  const first = list.find((l) => Number(l?.divideWeight) > 0 && Number(l?.netWeight) > 0);
  if (!first) return null;
  const unit = divideUnitLabel(first.divideType);
  let qty = 0;
  for (const l of list) {
    const w = Number(l?.divideWeight);
    const n = Number(l?.netWeight);
    if (!(w > 0) || !(n > 0)) continue;
    if (divideUnitLabel(l.divideType) !== unit) continue;
    qty += n / w;
  }
  return { qty: Math.round(qty * 1000) / 1000, unit };
}
