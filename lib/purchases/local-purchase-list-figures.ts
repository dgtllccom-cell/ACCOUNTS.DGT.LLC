/**
 * The goods figures the Local Purchase list shows beside each bill (owner 31-Dec-2026): size / brand / origin, gross and net weight,
 * how the net weight is divided, and the unit price with what it is charged on. Display only; it never changes an amount.
 *
 * A Local Purchase rate is charged on the net kilograms, or on the package ("per_bag"). The divide weight (1 kg, 50 kg, 1000 kg …)
 * says in which unit the bill is read, so the price of one divide unit is rate × divide weight.
 */
import { conditionFromStored, parseStoredPaymentMode } from "@/lib/purchases/local-purchase-wizard";

type Row = Record<string, any>;
export type ListFigures = {
  sizes: string[]; brands: string[]; origins: string[];
  gross: number; net: number;
  /** weight of one divide unit, how many units the bill has; null when the lines are divided differently or not at all */ divide: { weight: number; units: number } | null;
  /** lowest and highest rate of the bill's lines; `basis` is null when the lines are priced differently */ price: { from: number; to: number; basis: "kg" | "package" | null } | null;
  /** price of one divide unit, when it is not simply the price of a kilogram */ divideUnitPrice: number | null;
};

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const words = (values: unknown[]) => [...new Set(values.map((v) => String(v ?? "").trim()).filter((v) => v && !/^(-|—|nil|n\/a)$/i.test(v)))];
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

function linesOf(row: Row): Row[] {
  let raw = row.line_items ?? row.lineItems ?? row.items;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
  return Array.isArray(raw) && raw.length ? raw : [row];
}

function detailsOf(row: Row): Row | null {
  let details = row.loading_details ?? row.loadingDetails;
  if (typeof details === "string") { try { details = JSON.parse(details); } catch { details = null; } }
  return details && typeof details === "object" ? details : null;
}

export function localPurchaseListFigures(row: Row): ListFigures {
  const lines = linesOf(row).map((l) => ({
    size: l.size, brand: l.brand, origin: l.origin ?? l.origin_country_name,
    gross: num(l.totalGrossWeight ?? l.total_gross_weight), net: num(l.netWeight ?? l.net_weight),
    divide: num(l.divideKgs ?? l.divide_kgs), rate: num(l.purchaseRate ?? l.purchase_rate),
    basis: /bag|package/i.test(String(l.rateType ?? l.rate_type ?? "")) ? "package" as const : "kg" as const,
  }));
  const sum = (k: "gross" | "net") => round(lines.reduce((t, l) => t + l[k], 0));
  const net = sum("net") || num(row.net_weight), gross = sum("gross") || num(row.total_gross_weight);
  const weights = [...new Set(lines.map((l) => l.divide))], weight = weights.length === 1 ? weights[0] : 0;
  const rates = lines.map((l) => l.rate).filter((r) => r > 0), bases = [...new Set(lines.map((l) => l.basis))];
  const price = rates.length ? { from: Math.min(...rates), to: Math.max(...rates), basis: bases.length === 1 ? bases[0] : null } : null;
  const origins = words(lines.map((l) => l.origin));
  return {
    sizes: words(lines.map((l) => l.size)), brands: words(lines.map((l) => l.brand)), origins: origins.length ? origins : words([row.origin_country_name]), gross, net,
    divide: weight > 0 && net > 0 ? { weight, units: round(net / weight) } : null, price,
    divideUnitPrice: price && price.basis === "kg" && price.from === price.to && weight > 0 && weight !== 1 ? round(price.from * weight, 2) : null,
  };
}

/** The date written on the supplier's bill, or "" when nobody has written it. */
export function writtenBillDate(row: Row): string {
  const written = String(detailsOf(row)?.billDate ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(written) ? written : "";
}

/** The date written on the bill (kept with the bill as loading_details.billDate), else the day it was entered. */
export function localPurchaseBillDate(row: Row): string {
  const written = writtenBillDate(row);
  if (written) return written;
  const made = row.created_at ?? row.purchase_date, day = made ? new Date(made) : null;
  return day && !Number.isNaN(day.getTime()) ? day.toISOString().slice(0, 10) : "";
}

/** `days` after a yyyy-mm-dd day. */
export function dayAfter(day: string, days: number): string {
  const at = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return "";
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Credit days and the day the money is due, from the bill's own payment plan. */
export function localPurchaseListTerms(row: Row): { credit: boolean; days: number; due: string } {
  const details = detailsOf(row);
  const mode = row.payment_mode ?? row.paymentMode, credit = Boolean(String(mode ?? "").trim()) && conditionFromStored(mode).condition === "Credit";
  const plan = parseStoredPaymentMode(mode) as Record<string, unknown>;
  return { credit, days: credit ? num(details?.paymentPlan?.creditDays) : 0, due: String((credit ? plan.creditDueDate : plan.remainingDate) || "") };
}
