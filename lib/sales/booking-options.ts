import type { OptionKind } from "@/lib/master-data/option-masters-client";

/**
 * Pick-lists of the Sales Booking form that the users extend themselves ("+ New"): kept once in Settings → Option Masters.
 * The built-in choices stay in SBK_OPTIONS (translated labels); a value typed by a user is stored and shown as written.
 */
export const SBK_OPTION_KINDS = {
  pay: "sales_payment_type",
  // One shared list for Purchase Booking and Sales Booking (Settings → Option Masters)
  paymethod: "payment_method",
  cond: "payment_condition",
  ctype: "container_type",
  csize: "container_size",
} as const satisfies Record<string, OptionKind>;

/** Kinds a sales user may read and add to from the booking form itself. */
export const SALES_OPTION_KINDS: readonly OptionKind[] = [...Object.values(SBK_OPTION_KINDS), "sales_unit"];

/** A packing unit with the weight of ONE unit, e.g. BAGS of 50 kg net / 50.25 kg gross. */
export type SalesUnit = { name: string; netKg: number; grossKg: number };

const kg = (n: number) => String(Math.round(n * 1000) / 1000);

/** Stored as one readable value: "BAGS · 50 / 50.25 kg". */
export function salesUnitCode(unit: SalesUnit): string {
  return `${unit.name} · ${kg(unit.netKg)} / ${kg(unit.grossKg)} kg`;
}

export function parseSalesUnit(code: unknown): SalesUnit | null {
  const m = /^(.+?) · (\d+(?:\.\d+)?) \/ (\d+(?:\.\d+)?) kg$/.exec(String(code ?? "").trim());
  return m ? { name: m[1], netKg: Number(m[2]), grossKg: Number(m[3]) } : null;
}

/** What the user typed for a new unit; the reason when it cannot be used. An empty gross means "same as net". */
export function cleanSalesUnit(input: { name: string; net: string | number; gross: string | number }): { unit: SalesUnit } | { error: "name" | "gross" } {
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40).toUpperCase();
  const netKg = Number(input.net);
  const grossKg = String(input.gross ?? "").trim() === "" ? netKg : Number(input.gross);
  if (!name || !(netKg > 0)) return { error: "name" };
  if (!(grossKg >= netKg)) return { error: "gross" };
  return { unit: { name, netKg, grossKg } };
}

type PricedLine = { priceBasis?: string | null; divideKgs?: unknown; billedQty?: unknown; netWeight?: unknown; qtyName?: string | null; unit?: string | null };

/** How a goods line is priced: per unit, or total net KG ÷ a divisor. Reads the saved line; nothing is priced again here. */
export function linePricing(line: PricedLine): { basis: "unit" | "kg" | "ton" | "custom"; divisor: number; divided: number | null; unitName: string } {
  const basis = line.priceBasis === "kg" || line.priceBasis === "ton" || line.priceBasis === "custom" ? line.priceBasis : "unit";
  const divisor = basis === "kg" ? 1 : basis === "ton" ? 1000 : basis === "custom" ? Number(line.divideKgs) || 0 : 0;
  const saved = Number(line.billedQty);
  const divided = divisor > 0 ? (saved > 0 ? saved : (Number(line.netWeight) || 0) / divisor) : null;
  return { basis, divisor, divided, unitName: line.qtyName || line.unit || "" };
}

/** Balance of a lot after this booking. `sold` is what the other bookings hold; a posted booking is already inside the stock figures. */
export function lotBalance(input: { total: number | null; sold: number; own: number; posted: boolean }): { sold: number; balance: number | null } {
  const sold = input.posted ? Math.max(input.sold, input.own) : input.sold + input.own;
  return { sold, balance: input.total == null ? null : Math.max(0, input.total - sold) };
}
