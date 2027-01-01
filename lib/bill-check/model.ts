/**
 * Journal Bill Checking (owner, 31 Dec 2026) — one bill on one screen: goods, loadings, the bill's CR and DR entry, every payment.
 * Purchase bills show the purchase only and sales bills the sale only; the Warehouse Register bill also shows what was sold from it.
 * Types and pure helpers: nothing here reads or changes data.
 */
import type { BoardRow } from "@/lib/transfer-board/model";

export type Qty = { qty: number | null; unit: string; gross: number | null; net: number | null };
export type Account = { name: string; code: string };
export type Party = Account & { company: string; country: string; currency: string; taxNo: string; person: string; contact: string; address: string };

export type CheckGoods = {
  name: string; brand: string; size: string; hs: string; origin: string; lot: string;
  q: Qty; price: number | null; perUnit: boolean; currency: string; amount: number | null;
  final: { currency: string; amount: number } | null; rate: string;
  loaded: Qty | null; sold: Qty | null;
};
export type CheckLoad = {
  id: string; no: string; date: string; goods: string; q: Qty;
  bl: string; vessel: string; container: string; seal: string; truck: string; driver: string; phone: string; mode: string;
  from: string; fromSub: string; to: string; toSub: string; received: string; status: string;
};
export type CheckEntry = { type: "DR" | "CR"; serial: string; account: Account; details: string; amount: number; currency: string; date: string };
export type CheckPayment = {
  id: string; serial: string; date: string; user: string; kind: string; method: string; details: string;
  dr: Account; cr: Account; roznamcha: string; amount: number; currency: string; rate: number | null;
  /** The part of the bill it pays, in the bill's own currency; null when that cannot be known. */
  applied: number | null;
};
export type CheckSale = {
  id: string; no: string; date: string; customer: Account; goods: string; brand: string; size: string; lot: string; q: Qty;
  price: number | null; currency: string; amount: number | null; final: { currency: string; amount: number } | null; rate: string;
  paid: number | null; payment: string; posted: boolean; href: string;
};
export type CheckTransfer = { key: "purchase" | "sales" | "roznamcha" | "journal" | "warehouse"; done: boolean; no: string; date: string };

export type BillCheck = {
  /** What the user wrote on the bill (loading, payment, goods and final report), with its heading. */
  notes?: [string, string][];
  /** Notify party written on the bill, when there is one. */
  notify: string;
  row: BoardRow; company: string; dr: Party; cr: Party;
  /** Logo, address and contact of the branch's own company, as kept in its branding. */
  brand?: { logo: string; address: string; phone: string; email: string };
  goods: CheckGoods[]; loads: CheckLoad[]; entries: CheckEntry[]; payments: CheckPayment[]; transfers: CheckTransfer[];
  /** Only for the Warehouse Register bill. */
  sales: CheckSale[] | null; soldTotal: Qty[] | null;
};

const key = (v: string) => v.trim().toLowerCase();
const add = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a + b) * 1000) / 1000);
export const ZERO = (unit: string): Qty => ({ qty: 0, unit, gross: 0, net: 0 });

/** Sum per unit: cartons and bags are never added together. A figure that one row does not hold stays unknown. */
export function sumQty(list: Qty[]): Qty[] {
  const out = new Map<string, Qty>();
  for (const q of list) {
    const k = key(q.unit), was = out.get(k);
    out.set(k, was ? { unit: was.unit, qty: add(was.qty, q.qty), gross: add(was.gross, q.gross), net: add(was.net, q.net) } : { ...q });
  }
  return [...out.values()];
}
const sub = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a - b) * 1000) / 1000);
export const minus = (a: Qty, b: Qty | null): Qty => (b ? { unit: a.unit, qty: sub(a.qty, b.qty), gross: sub(a.gross, b.gross), net: sub(a.net, b.net) } : { unit: a.unit, qty: null, gross: null, net: null });
/** What is left of `total` per unit after `used`. */
export function leftOf(total: Qty[], used: Qty[]): Qty[] {
  return total.map((t) => minus(t, used.find((u) => key(u.unit) === key(t.unit)) ?? (used.some((u) => !u.unit && u.qty) ? null : ZERO(t.unit))));
}

/**
 * Give loaded / sold quantities to the goods lines. One line takes everything of its unit; with more lines a row goes to the only
 * line with that name, and when two lines have the same name the split is not known (null, shown as a dash).
 */
export function shareOut(lines: { name: string; unit: string }[], used: { name: string; q: Qty }[]): (Qty | null)[] {
  if (lines.length === 1) {
    const all = sumQty(used.map((u) => ({ ...u.q, unit: u.q.unit || lines[0].unit })));
    return [all.length === 0 ? ZERO(lines[0].unit) : all.length === 1 && key(all[0].unit) === key(lines[0].unit) ? { ...all[0], unit: lines[0].unit } : null];
  }
  const unknown = used.some((u) => (u.q.qty ?? 0) > 0 && !lines.some((l) => key(l.name) === key(u.name)));
  return lines.map((l) => {
    const mine = used.filter((u) => key(u.name) === key(l.name));
    if (lines.filter((x) => key(x.name) === key(l.name)).length > 1) return mine.length || unknown ? null : ZERO(l.unit);
    if (!mine.length) return unknown ? null : ZERO(l.unit);
    const all = sumQty(mine.map((u) => ({ ...u.q, unit: u.q.unit || l.unit })));
    return all.length === 1 ? all[0] : null;
  });
}

/** Balance of the bill after each payment, oldest payment first. After a payment whose share is not known the balance is not known either. */
export function runningBalance(total: number, payments: Pick<CheckPayment, "applied">[]): (number | null)[] {
  let left: number | null = total;
  return payments.map((p) => {
    left = left === null || p.applied === null ? null : Math.round((left - p.applied) * 100) / 100;
    return left;
  });
}

/**
 * The part of a bill a loading page prints. No ids: the whole bill. Several ids (containers of one loading): added up into one loading.
 * Null when the asked loading is not on the bill, so a wrong paper is never shown.
 */
export function oneLoading(c: BillCheck, ids: string[], index?: number): { check: BillCheck; load?: number } | null {
  if (!ids.length && index === undefined) return { check: c };
  let at = c.loads.flatMap((l, i) => (ids.includes(l.id) ? [i] : []));
  if (!at.length && index !== undefined && c.loads[index]) at = [index];
  if (!at.length || (ids.length > 1 && at.length !== ids.length)) return null;
  if (at.length === 1) return { check: c, load: at[0] };
  const parts = at.map((i) => c.loads[i]), join = (k: "no" | "bl" | "container" | "seal" | "truck" | "driver" | "goods") => [...new Set(parts.map((x) => x[k]).filter(Boolean))].join(", ");
  const total = sumQty(parts.map((x) => x.q));
  const merged: CheckLoad = { ...parts[0], no: join("no"), bl: join("bl"), container: join("container"), seal: join("seal"), truck: join("truck"), driver: join("driver"), goods: join("goods"), q: total.length === 1 ? total[0] : { qty: null, unit: "", gross: null, net: null } };
  return { check: { ...c, loads: c.loads.flatMap((l, i) => (i === at[0] ? [merged] : at.includes(i) ? [] : [l])) }, load: at[0] };
}
