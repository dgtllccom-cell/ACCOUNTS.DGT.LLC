/**
 * How ONE posted entry reads in the Ledger and in the General Roznamcha (owner design, 30-Dec-2026).
 * Every fact has its own column: book (B/R) · book no. · type · number · short details.
 * A booking shows goods, quantity, weights and its total in the currency it was bought / sold in.
 * A payment shows its way (TT, cheque, cash) with the bank under it, its own number, the bill it belongs to, and only
 * "Advance payment: 10,000.00 USD · Rate 3.6750". Nothing stored is changed: this only reads the saved entry.
 */
import { t } from "@/lib/i18n/ui";
import type { LedgerBill, LedgerBillKind } from "@/lib/reports/detailed-ledger-source";

export type PostingEntry = {
  sourceModule?: string | null;
  sourceType?: string | null;
  entryCategory?: string | null;
  journalNo?: string | null;
  referenceNo?: string | null;
  narration?: string | null;
  bill?: LedgerBill | null;
};
export type PostingMoney = { currency?: string | null; amount: number; usdAmount?: number | null; usdRate?: number | null; canSeeUsd: boolean };
export type PostingBook = "B/R" | "BK/R" | "C/R";
export type PaymentWay = "tt" | "cheque" | "cash" | "bank" | "business";
export type PaymentStage = "advance" | "remaining" | "credit" | "final" | "receipt";
export type PostingBillKind = LedgerBillKind | "sales_bill";

export type PostingView = {
  book: PostingBook;
  /** the book's own running number (BUS-/BNK-/CSH-); null when the entry was saved without one */
  bookNo: string | null;
  kind: "bill" | "payment" | "other";
  billKind: PostingBillKind | null;
  /** the number of the bill the entry belongs to */
  billNo: string | null;
  way: PaymentWay | null;
  stage: PaymentStage | null;
  bank: string | null;
  /** what stands in the Number column: the bill's number, or the payment's own TT / cheque / receipt number */
  number: string | null;
  goods: string | null;
  quantity: number | null;
  unit: string | null;
  grossKg: number | null;
  netKg: number | null;
  total: number | null;
  totalCurrency: string | null;
};

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const number = (v: string | null | undefined) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return v && Number.isFinite(n) && n > 0 ? n : null;
};
/** "AE-001-0009 / AE-001-0009" and "SO-00000006 / DUBAI-00000006": the system number is the first one */
const firstRef = (v: string | null | undefined) => text(v)?.split(" / ")[0]?.trim() || null;

function readNarration(narration: string | null | undefined) {
  const facts = new Map<string, string>();
  const words = new Set<string>();
  for (const part of String(narration ?? "").split(" | ")) {
    const m = /^([A-Za-z][A-Za-z# ]*?):\s*([\s\S]+)$/.exec(part.trim());
    if (m) { const key = m[1].toLowerCase(); if (!facts.has(key)) facts.set(key, m[2].trim()); }
    else if (part.trim()) words.add(part.trim().toLowerCase());
  }
  return { get: (key: string) => facts.get(key) ?? null, has: (word: string) => words.has(word) };
}

const STAGES: Array<[RegExp, PaymentStage]> = [[/advance/, "advance"], [/remaining/, "remaining"], [/credit_payment/, "credit"], [/final/, "final"]];

export function postingView(entry: PostingEntry): PostingView {
  const module = String(entry.sourceModule ?? "").toLowerCase();
  const type = String(entry.sourceType ?? "").toLowerCase();
  const category = String(entry.entryCategory ?? "").toLowerCase();
  const journalNo = text(entry.journalNo);
  const facts = readNarration(entry.narration);
  const bill = entry.bill ?? null;

  const numbered = journalNo && /^(BUS|BNK|CSH)-\d+$/i.test(journalNo) ? journalNo.toUpperCase() : null;
  const book: PostingBook = numbered
    ? numbered.startsWith("BNK") ? "BK/R" : numbered.startsWith("CSH") ? "C/R" : "B/R"
    : category === "bank" ? "BK/R" : category === "cash" || module === "cash_entry" ? "C/R" : "B/R";

  const view: PostingView = {
    book, bookNo: numbered, kind: "other", billKind: null, billNo: null, way: null, stage: null, bank: null, number: firstRef(entry.referenceNo),
    goods: null, quantity: null, unit: null, grossKg: null, netKg: null, total: null, totalCurrency: null,
  };

  const purchase = module === "purchase" || module === "purchase_booking";
  const sales = module === "sales" || module === "sales_booking" || module === "local_sales";
  // a sale settled without cash or bank is stored as a payment with the bill's own narration (no System Bill in it)
  const isPayment = (purchase || sales) && /payment$/.test(type) && type !== "sales_transfer_to_payment"
    && !(sales && category === "business" && !facts.get("system bill"));
  const isBill = module === "local_purchase" || (purchase && type === "purchase_booking_transfer") || (sales && !isPayment);

  if (isPayment) {
    const daily = /S#\s*([^\s|]+)/.exec(String(entry.narration ?? ""))?.[1] ?? null;
    const own = facts.get("no") ?? facts.get("tt ref") ?? text(entry.referenceNo);
    const saved = String(facts.get("transfer type") ?? "").toLowerCase();
    const bank = facts.get("bank");
    view.kind = "payment";
    view.billKind = purchase ? "purchase_booking" : bill?.kind ?? "sales_bill";
    view.billNo = facts.get("system bill") ?? firstRef(daily) ?? firstRef(facts.get(purchase ? "purchase bill" : "sales bill"));
    view.stage = sales ? "receipt" : STAGES.find(([re]) => re.test(type))?.[1] ?? "advance";
    view.way = category === "cash" || facts.has("cash") ? "cash"
      : facts.has("business") ? "business"
      : /cheque|check/.test(saved) ? "cheque"
      // older payments saved the way only as "Bank" and wrote TT in the number or in the bank field
      : /\btt\b/.test(saved) || /^tt\b/i.test(String(own ?? "")) || /^tt$/i.test(String(bank ?? "")) ? "tt"
      : "bank";
    view.bank = view.way !== "cash" && bank && !/^(bank|tt)$/i.test(bank) ? bank : null;
    view.number = own;
    return view;
  }

  if (isBill) {
    const label = module === "local_purchase" ? "local purchase" : purchase ? "purchase bill" : "sales bill";
    const [qty, ...unit] = (facts.get("qty") ?? "").split(/\s+/);
    const [price, currency] = (facts.get(purchase ? "purchase price" : "sales price") ?? "").split(/\s+/);
    const saidGoods = module === "local_purchase"
      ? facts.get(label)?.replace(/ - [^-]*$/, "") ?? null
      : facts.get("goods");
    view.kind = "bill";
    view.billKind = bill?.kind ?? (module === "local_purchase" ? "local_purchase" : purchase ? "purchase_booking" : "sales_bill");
    view.billNo = view.number = bill?.number ?? firstRef(entry.referenceNo) ?? facts.get(label);
    view.goods = bill?.goods ?? (saidGoods && saidGoods !== "Purchase Goods" ? saidGoods : null);
    view.quantity = bill?.quantity || number(qty);
    view.unit = bill?.unit ?? text(unit.join(" "));
    view.grossKg = bill?.grossKg || number(facts.get("gross wt")?.replace(/\s*KG$/i, ""));
    view.netKg = bill?.netKg || number(facts.get("net wt")?.replace(/\s*KG$/i, ""));
    view.total = bill?.purchaseAmount || number(price);
    view.totalCurrency = bill?.purchaseAmount ? bill.purchaseCurrency : text(currency);
  }
  return view;
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const tr = (lang: string, key: string, fallback: string) => t(lang as never, key as never, fallback);

const BILL_KEYS: Record<PostingBillKind, [string, string]> = {
  purchase_booking: ["ldg.cat_purchase_booking", "Purchase Booking"],
  sales_booking: ["ldg.cat_sales_booking", "Sales Booking"],
  local_purchase: ["ldg.cat_local_purchase", "Local Purchase"],
  local_sales: ["ldg.cat_local_sales", "Local Sales"],
  sales_bill: ["pv.sales_bill", "Sales Bill"],
};
const WAY_KEYS: Record<PaymentWay, [string, string]> = {
  tt: ["pv.way_tt", "Bank TT"], cheque: ["pv.way_cheque", "Cheque"], cash: ["pv.way_cash", "Cash"],
  bank: ["pv.way_bank", "Bank Transfer"], business: ["pv.way_business", "Business Transfer"],
};
const STAGE_KEYS: Record<PaymentStage, [string, string]> = {
  advance: ["pv.stage_advance", "Advance payment"], remaining: ["pv.stage_remaining", "Remaining payment"],
  credit: ["pv.stage_credit", "Credit payment"], final: ["pv.stage_final", "Final payment"], receipt: ["pv.stage_receipt", "Payment received"],
};
const BOOK_KEYS: Record<PostingBook, [string, string]> = {
  "B/R": ["pv.book_business", "Business Roznamcha"], "BK/R": ["pv.book_bank", "Bank Roznamcha"], "C/R": ["pv.book_cash", "Cash Roznamcha"],
};

export const postingBookName = (view: PostingView, lang: string) => tr(lang, ...BOOK_KEYS[view.book]);

/** Short name for the Type column; null for entries that are neither a bill nor a bill's payment (the screen keeps its own name for those). */
export function postingTypeLabel(view: PostingView, lang: string): string | null {
  if (view.kind === "payment" && view.way) return tr(lang, ...WAY_KEYS[view.way]);
  return view.kind === "bill" && view.billKind ? tr(lang, ...BILL_KEYS[view.billKind]) : null;
}

/** The Details column, line by line; the first line is the main one. Empty for "other" entries: the saved narration is shown as it is. */
export function postingDetailLines(view: PostingView, m: PostingMoney, lang: string, goodsName: (v: string) => string = (v) => v): string[] {
  if (view.kind === "payment") {
    const stage = tr(lang, ...STAGE_KEYS[view.stage ?? "advance"]);
    const usd = m.canSeeUsd && Number(m.usdAmount) > 0 && Number(m.usdRate) > 0 && String(m.currency ?? "").toUpperCase() !== "USD";
    const paid = usd
      ? `${money(Number(m.usdAmount))} USD · ${tr(lang, "pv.rate", "Rate")} ${Number(m.usdRate).toFixed(4)}`
      : `${money(m.amount)} ${m.currency ?? ""}`.trim();
    const bill = view.billKind && view.billNo ? `${tr(lang, ...BILL_KEYS[view.billKind])} ${view.billNo}` : null;
    return [bill, `${stage}: ${paid}`].filter((x): x is string => Boolean(x));
  }
  if (view.kind !== "bill") return [];
  const weights = [
    view.grossKg ? `${tr(lang, "pv.gross", "Gross")} ${plain(view.grossKg)} KG` : null,
    view.netKg ? `${tr(lang, "pv.net", "Net")} ${plain(view.netKg)} KG` : null,
  ].filter(Boolean).join(", ");
  // a role that may not see foreign-currency figures gets the total only when it is in the account's own currency
  const showTotal = view.total && view.totalCurrency && (m.canSeeUsd || view.totalCurrency.toUpperCase() === String(m.currency ?? "").toUpperCase());
  return [
    [view.goods ? goodsName(view.goods) : null, view.quantity ? `${plain(view.quantity)}${view.unit ? ` ${view.unit}` : ""}` : null].filter(Boolean).join(", "),
    weights,
    showTotal ? `${tr(lang, "pv.total", "Total")} ${money(view.total!)} ${view.totalCurrency}` : "",
  ].filter(Boolean);
}
