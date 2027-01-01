import type { BillJourney, LocalLoaded } from "@/lib/journal/bill-journey";
import type { PaymentCategory, PaymentEntryDetails } from "./entry-details";

export type FxOperator = "mul" | "div";
export type BillAccount = { id?: string; no: string; name: string; company?: string; type?: string; branch?: string; currency?: string; balance?: number | null };

/** One bill as the payment screen shows it. "bill" figures are in the currency the bill was made in, "final" ones in the branch currency. */
export type BillPaymentBill = {
  side: "purchase" | "sales";
  kind: "advance" | "remaining" | "credit";
  billNo: string;
  country: string; branch: string; user: string; role: string; date: string;
  quantity: number; unit: string; gross: number; net: number;
  purchaseAccount: BillAccount; salesAccount: BillAccount; paymentType: string;
  billCurrency: string; finalCurrency: string;
  /** final units for one bill unit, e.g. 1/78.3 for a PKR bill that divides by 78.3 */
  factor: number; operator: FxOperator;
  total: number; totalFinal: number; paid: number; paidFinal: number; balance: number; balanceFinal: number;
  goods: BillGoodsLine[];
  /** display only: the agreed advance % of an advance bill (0 / undefined = no advance lines) */
  advancePercent?: number;
  /** display only: the bill's country, for the print's company header (branding) */
  countryId?: string | null;
  /** display only: a short branch code, when the record has one */
  branchCode?: string;
  /** display only: the menu this bill was opened from, for the titles; stage is its page when that is not the kind (Endorsement, Final) */
  module?: "purchase_booking" | "local_purchase" | "sales_booking" | "local_sales"; stage?: "endorsement" | "final";
  /** display only: where and when the goods load and arrive, as saved on the bill */
  loading?: string; receiving?: string;
  /** display only: a booking's loading and receiving with where the goods are now; a local bill's loaded yes or not yet */
  journey?: BillJourney; loaded?: LocalLoaded;
};

/** "Country · port, dd/mm/yyyy" for loading and receiving, from whichever names the bill's own form saved them under. */
export function billPlaces(form: Record<string, unknown>): { loading: string; receiving: string } {
  const first = (...keys: string[]) => keys.map((key) => String(form[key] ?? "").trim()).find(Boolean) ?? "";
  const day = (value: string) => (/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join("/") : value);
  const place = (country: string, port: string, date: string) => [[country, port].filter((x, i, all) => x && all.indexOf(x) === i).join(" · "), day(date)].filter(Boolean).join(", ");
  return {
    loading: place(first("loadingCountry", "originCountry"), first("loadingPort", "loadingBorder", "airportName", "originPort"), first("loadingDate")),
    receiving: place(first("receivedCountry", "receivingCountry", "destCountry", "destinationCountry"), first("receivedPort", "receivingPort", "destinationPort"), first("receivedDate", "receivingDate", "arrivalDate")),
  };
}

export type BillGoodsLine = {
  name: string; size?: string; brand?: string; origin?: string; quantity: number; gross: number; net: number; price?: number | null; per?: string; amount: number; final: number;
  /** display only (goods table): HS code, packing name, divide / price basis as saved on the bill */
  /** charged on top of quantity × price, so the amount can be followed */
  freight?: number; hsCode?: string; qtyName?: string; divideType?: string; divideWeight?: number; priceType?: string;
};

export type BillPaymentRow = {
  id: string; serial: string; date: string; user: string; kind: string;
  dr: BillAccount; cr: BillAccount;
  category: PaymentCategory | null; rozSerial: string;
  amount: number; factor: number; final: number; balance: number;
  narration: string; entry: PaymentEntryDetails | null;
  /** display only: the user's profile code, when the data has one */
  userCode?: string;
  /** display only: the branch the entry was posted in, when the data has it */
  branch?: string;
};

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** The rate as a person writes it: 78.3 for a bill that divides, 3.67 for one that multiplies. */
export function typedRate(factor: number, operator: FxOperator): number {
  if (!(factor > 0)) return 1;
  // the stored factor has 8 decimals, so 1/78.4 comes back as 78.40001: four decimals give the typed rate again
  return operator === "div" ? round(1 / factor, 4) : round(factor, 6);
}
export const factorOf = (rate: number, operator: FxOperator) => (rate > 0 ? (operator === "div" ? 1 / rate : rate) : 0);

export const parseAmount = (value: string) => {
  const clean = value.replace(/[,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
};

export function statusOf(bill: Pick<BillPaymentBill, "total" | "paid" | "balance">) {
  const percent = bill.total > 0 ? Math.min(100, (bill.paid / bill.total) * 100) : 0;
  const state = bill.paid <= 0 ? "unpaid" as const : bill.balance <= 0.01 ? "paid" as const : "partly" as const;
  // a bill that still owes a few fils is never called 100% paid
  return { percent: state === "partly" ? Math.min(99.9, round(percent, 1)) : round(percent, 1), state };
}

/** Balance after each entry, oldest first (payments of one day by their serial), in the bill's own currency. */
export function withBalances<T extends { amount: number; date: string; serial?: string }>(rows: T[], total: number, before = 0): Array<T & { balance: number }> {
  let paid = before;
  return [...rows].sort((a, b) => a.date.localeCompare(b.date) || (a.serial ?? "").localeCompare(b.serial ?? "", "en", { numeric: true })).map((row) => {
    paid += row.amount;
    return { ...row, balance: Math.max(0, round(total - paid, 4)) };
  });
}

/** Older entries have no saved details: the Roznamcha they were posted in is read from the entry itself. */
export function categoryOfSaved(entry: PaymentEntryDetails | null | undefined, ...hints: unknown[]): PaymentCategory | null {
  if (entry?.category) return entry.category;
  const text = hints.map((hint) => String(hint ?? "").toLowerCase()).join(" ");
  if (/\bcash\b/.test(text)) return "cash";
  if (/\bbank\b|current account/.test(text)) return "bank";
  if (/exchange|transfer/.test(text)) return "exchange";
  return null;
}

/** What has to be right before Save works; the window marks these boxes red. */
export function entryProblems(input: { amount: string; rate: string; needsRate: boolean; accountId: string; balance: number }): Array<"account" | "amount" | "over" | "rate"> {
  const problems: Array<"account" | "amount" | "over" | "rate"> = [];
  const amount = parseAmount(input.amount);
  if (!input.accountId) problems.push("account");
  if (!(amount > 0)) problems.push("amount");
  else if (amount > input.balance + 0.005) problems.push("over");
  if (input.needsRate && !(parseAmount(input.rate) > 0)) problems.push("rate");
  return problems;
}

const firstNumber = (...values: unknown[]) => values.map(Number).find((value) => Number.isFinite(value) && value !== 0) ?? 0;

/** One goods line of a saved bill; the saved final amount wins over a computed one. */
export function billGoodsLine(g: Record<string, any>, factor: number): BillGoodsLine {
  const amount = firstNumber(g.totalAmount, g.amount);
  // a Local Sale line names its price basis ("kg" and how many kg one price covers) in place of a price and divide type
  const byKg = g.priceBasis === "kg" && !g.priceType, kgs = Number(g.divideKgs) > 0 ? Number(g.divideKgs) : 1;
  const perKg = byKg || String(g.priceType || "").toLowerCase().includes("kg");
  return {
    name: String(g.goodsName || g.productName || g.name || ""), size: String(g.sizeName || g.size || ""), brand: String(g.brandName || g.brand || ""), origin: String(g.origin || ""),
    quantity: firstNumber(g.qtyNo, g.quantity, g.qty), gross: firstNumber(g.grossWeight, g.qtyKgs), net: firstNumber(g.netWeight, g.netKgs),
    price: firstNumber(g.coursePrice, g.unitPrice, g.price) || null, per: Number(g.divideWeight) > 1 ? `${Number(g.divideWeight)} kg` : perKg ? "kg" : String(g.qtyName || g.unit || ""),
    amount, final: firstNumber(g.finalAmount, g.localAmount) || amount * factor,
    hsCode: String(g.hsCode || g.hs_code || ""), qtyName: String(g.qtyName || g.unit || ""),
    divideType: byKg ? "D/KGs" : String(g.divideType || ""), divideWeight: byKg ? kgs : Number(g.divideWeight) > 0 ? Number(g.divideWeight) : undefined,
    priceType: byKg ? (kgs > 1 ? `Price / ${kgs} Kg` : "Price / Kg") : String(g.priceType || ""), freight: Number(g.freight || g.freightIca) || undefined,
  };
}

/**
 * The goods of one loading as the bill describes them: brand, size, origin, packing, divide and price stay the contract's own, the quantity and the
 * weight are what was loaded. A loading of a bill with several goods is split only when it carries the whole bill; otherwise one line names them all.
 */
export function loadedGoodsLines(lines: BillGoodsLine[], loaded: { quantity: number; gross: number; net: number; value: number }, factor: number): BillGoodsLine[] {
  const total = lines.reduce((sum, g) => sum + g.quantity, 0);
  if (lines.length > 1 && Math.abs(total - loaded.quantity) < 0.0001) return lines;
  const same = <K extends keyof BillGoodsLine>(key: K) => (lines.every((g) => g[key] === lines[0]?.[key]) ? lines[0]?.[key] : undefined);
  const names = (key: "name" | "brand" | "size" | "origin" | "hsCode") => [...new Set(lines.map((g) => g[key]).filter(Boolean))].join(" / ");
  return [{
    name: names("name"), brand: names("brand"), size: names("size"), origin: names("origin"), hsCode: names("hsCode"), qtyName: same("qtyName") ?? "",
    divideType: same("divideType"), divideWeight: same("divideWeight"), price: same("price"), priceType: same("priceType"), per: same("per"),
    quantity: loaded.quantity, gross: loaded.gross, net: loaded.net, amount: loaded.value, final: loaded.value * factor,
  }];
}

/** Advance figures of an advance bill, for display (no advance % = null). */
export function advanceOf(bill: Pick<BillPaymentBill, "advancePercent" | "total" | "totalFinal" | "kind">) {
  const pct = Number(bill.advancePercent || 0);
  if (bill.kind !== "advance" || !(pct > 0)) return null;
  return { percent: pct, amount: round((bill.total * pct) / 100, 4), final: round((bill.totalFinal * pct) / 100, 4) };
}

/** "Divide total" of one goods line: net weight divided by the saved divide weight (1 when none). */
export function divideTotalOf(g: Pick<BillGoodsLine, "net" | "divideWeight">) {
  const w = Number(g.divideWeight || 1);
  return w > 0 ? g.net / w : g.net;
}

/** The short code of a transfer type: TT, CHQ, TR, MOB (a Settings transfer mode keeps its own short name). */
export function transferShort(type?: string): string {
  const t = String(type || "").trim();
  const low = t.toLowerCase();
  if (!t) return "";
  if (low === "bank" || /\btt\b|telegraph|bank transfer/.test(low)) return "TT";
  if (/cheque|check|chq/.test(low)) return "CHQ";
  if (/mobile|mob\b|app/.test(low)) return "MOB";
  if (/transfer|online|tr\b/.test(low)) return "TR";
  return t.length <= 4 ? t.toUpperCase() : t.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
}

/** "B/TT 0010-A2" for a bank entry; the saved number alone for other kinds; "" when there is none (cash). */
export function transferNoOf(row: Pick<BillPaymentRow, "entry" | "category">): string {
  const e = row.entry;
  if (!e?.number) return "";
  const short = (row.category ?? e.category) === "bank" ? transferShort(e.transferType) : "";
  return short ? `B/${short} ${e.number}` : e.number;
}

/** Today on the user's own calendar (toISOString would give yesterday until 04:00 in Dubai). */
export function localToday(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}
