/**
 * Shared money helpers for the dashboards (Super Admin / Country Admin / Branch) — pure functions, unit tested in
 * tests/dashboard/dashboard-money.test.ts.
 *
 * WHY: the stored bill columns are not reliable enough to sum directly (verified read-only on Production, 29 Dec 2026):
 *   - purchase_orders.total_goods_usd is saved UNCONVERTED (= total_goods_original, e.g. AE-001-0063: INR 374,440,000 stored
 *     as "USD 374,440,000"); sales_orders.total_goods_usd is sometimes 0 and sometimes the AED value;
 *   - exchange_rate is stored in both directions (INR 0.0418 multiplies, PKR 79 divides);
 *   - remaining_due / remaining_amount are sometimes in the purchase (original) currency and sometimes in the local currency.
 * The one value that is always right is the LOCAL value of the bill (total_goods_local, else order_total — the branch
 * country's currency). So every dashboard money figure starts from the local value, converts it to USD with the country
 * currency's latest Daily USD Rate (1 USD = rate units), and takes the open part of a bill as a SHARE whose unit is detected.
 */

export const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Local value of a bill: total_goods_local, else order_total (both in the branch country's currency). */
export function billLocalValue(totalGoodsLocal: unknown, orderTotal: unknown): number {
  const local = num(totalGoodsLocal);
  return local > 0 ? local : Math.max(num(orderTotal), 0);
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.005);
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 0);

/**
 * Open (unpaid) share 0..1 of a bill.
 * @param remaining  remaining_due (purchase) / remaining_amount (sales) — null when the bill has no such value
 * @param paid       what was paid, in the purchase/original currency (purchase: advance + remaining paid + credit; sales: paid_amount)
 * @param original   total in the purchase/original currency (total_goods_original)
 * @param local      total in the local currency (see billLocalValue)
 * The unit of `remaining` is detected: original when remaining + paid = original, local when remaining + paid(as local) = local.
 */
export function billOpenShare(input: { remaining: unknown; paid: unknown; original: unknown; local: unknown }): number {
  const original = Math.max(num(input.original), 0);
  const local = Math.max(num(input.local), 0);
  const paid = Math.max(num(input.paid), 0);
  const hasRemaining = input.remaining !== null && input.remaining !== undefined && input.remaining !== "";
  const remaining = Math.max(num(input.remaining), 0);
  if (!original && !local) return 0;
  if (hasRemaining) {
    if (remaining === 0) return 0;
    if (original > 0 && close(remaining + paid, original)) return clamp01(remaining / original);
    if (local > 0) {
      const paidLocal = original > 0 ? (paid * local) / original : paid;
      if (close(remaining + paidLocal, local)) return clamp01(remaining / local);
    }
    // no clean match: read it in the unit it fits in (original first, as the ERP saves it)
    if (original > 0 && remaining <= original * 1.005) return clamp01(remaining / original);
    if (local > 0) return clamp01(remaining / local);
    return 0;
  }
  // no remaining value saved: total − paid (paid is in the original currency)
  if (original > 0) return clamp01((original - paid) / original);
  return clamp01((local - paid) / local);
}

export type RateMap = Map<string, number>;

/** Daily USD Rates rows → map (1 USD = rate units); USD itself = 1. */
export function rateMap(rows: Array<{ currency: unknown; rate: unknown }>): RateMap {
  const m: RateMap = new Map();
  for (const r of rows) {
    const c = String(r.currency ?? "").trim().toUpperCase();
    const v = num(r.rate);
    if (c && v > 0) m.set(c, v);
  }
  m.set("USD", 1);
  return m;
}

/** amount in `currency` → USD; null when there is no rate (never guessed). */
export function toUsd(amount: number, currency: string | null | undefined, rates: RateMap): number | null {
  const c = String(currency ?? "").trim().toUpperCase();
  if (!amount) return 0;
  if (!c) return null;
  const r = rates.get(c);
  return r ? amount / r : null;
}

/** amount in `from` → `to` via USD; null when a rate is missing. */
export function convert(amount: number, from: string | null | undefined, to: string | null | undefined, rates: RateMap): number | null {
  const f = String(from ?? "").trim().toUpperCase(), t = String(to ?? "").trim().toUpperCase();
  if (!amount) return 0;
  if (f && f === t) return amount;
  const usd = toUsd(amount, f, rates);
  if (usd === null) return null;
  const r = rates.get(t);
  return r ? usd * r : null;
}

/** One bill's dashboard figures in USD. `null` = the country currency has no Daily USD Rate. */
export function billUsd(
  bill: { totalGoodsLocal: unknown; orderTotal: unknown; totalGoodsOriginal: unknown; remaining: unknown; paid: unknown; currency: string | null | undefined },
  rates: RateMap
): { local: number; open: number; total: number | null; openUsd: number | null } {
  const local = billLocalValue(bill.totalGoodsLocal, bill.orderTotal);
  const share = billOpenShare({ remaining: bill.remaining, paid: bill.paid, original: bill.totalGoodsOriginal, local });
  const open = local * share;
  return { local, open, total: toUsd(local, bill.currency, rates), openUsd: toUsd(open, bill.currency, rates) };
}

// ── cash / bank accounts ──────────────────────────────────────────────────────────────────────────────────────────────
/** Category codes of cash / bank accounts (enterprise_accounts.category). Plain "C" is NOT one: it is Customers. */
export const CASH_BANK_CATEGORY_CODES = ["B/C", "B", "BC", "BANK", "CASH", "BANK/CASH", "CASH/BANK", "B&C"] as const;
const BANK_CODES = new Set(["B", "BANK"]);
const CASH_CODES = new Set(["CASH"]);
/** "bank" in EN / UR / FA / PS / AR spellings */
export const BANK_WORD_RE = /bank|بینک|بنک|بانک|بنك|البنك/i;
/** "cash" in EN / UR / FA / PS / AR spellings */
export const CASH_WORD_RE = /\bcash\b|کیش|نقد|نقدی|صندوق|خزانہ|خزانه/i;

/**
 * Is this account a cash or bank account, and which one? null = neither.
 * Counts when: it is linked to a bank (bank_id); or its category is a cash/bank code (CASH_BANK_CATEGORY_CODES, or a live
 * account_categories code whose account_type is Bank/Cash — pass those in `extraCodes`); or, only when it has NO category,
 * its name says cash/bank. Income / expense / equity / liability accounts never count.
 * Split: bank_id, a bank code or a bank word in the name/category → bank; otherwise cash.
 */
export function classifyCashBank(
  a: { category?: unknown; name?: unknown; ledgerName?: unknown; bankId?: unknown; kind?: unknown },
  extraCodes: Iterable<string> = []
): "bank" | "cash" | null {
  const kind = String(a.kind ?? "").trim().toLowerCase();
  if (kind && kind !== "asset" && kind !== "bank" && kind !== "cash") return null;
  const cat = String(a.category ?? "").trim().toUpperCase();
  const text = `${String(a.name ?? "")} ${String(a.ledgerName ?? "")}`;
  const codes = new Set<string>([...CASH_BANK_CATEGORY_CODES, ...[...extraCodes].map((c) => String(c).trim().toUpperCase())]);
  codes.delete("C");
  const hasBank = a.bankId !== null && a.bankId !== undefined && String(a.bankId) !== "";
  const byCategory = !!cat && codes.has(cat);
  const byName = !cat && (BANK_WORD_RE.test(text) || CASH_WORD_RE.test(text));
  if (!hasBank && !byCategory && !byName) return null;
  if (hasBank || BANK_CODES.has(cat)) return "bank";
  if (CASH_CODES.has(cat)) return "cash";
  return BANK_WORD_RE.test(text) || BANK_WORD_RE.test(cat) ? "bank" : "cash";
}

/** Regex (Postgres ~*) used as the SQL pre-filter for possible cash / bank ledgers — classifyCashBank decides. */
export const CASH_BANK_NAME_PG_RE = "(bank|cash|بینک|بنک|بانک|بنك|کیش|نقد|صندوق|خزان)";

/* eslint-disable @typescript-eslint/no-explicit-any -- postgres.js fragment */
/**
 * SQL pre-filter (a superset) for cash / bank accounts; `ea` / `l` are the enterprise_accounts / ledgers aliases.
 * Select ea.category, ea.name, l.name, ea.bank_id, ea.kind alongside and let classifyCashBank decide.
 */
export function cashBankPrefilterSql(sql: any, ea: string, l: string): any {
  const E = sql.unsafe(ea), L = sql.unsafe(l);
  return sql`(${E}.bank_id is not null
    or upper(trim(coalesce(${E}.category, ''))) = any(${[...CASH_BANK_CATEGORY_CODES]}::text[])
    or trim(coalesce(${E}.category, '')) in (select ac.code from account_categories ac where ac.deleted_at is null and upper(trim(ac.code)) <> 'C' and (ac.account_type ilike 'bank%' or ac.account_type ilike 'cash%'))
    or (trim(coalesce(${E}.category, '')) = '' and (coalesce(${E}.name, '') ~* ${CASH_BANK_NAME_PG_RE} or coalesce(${L}.name, '') ~* ${CASH_BANK_NAME_PG_RE})))`;
}

/** Live account_categories codes whose account_type is Bank / Cash (pass to classifyCashBank as extraCodes). */
export function cashBankCategoryCodesSql(sql: any): any {
  return sql`select upper(trim(code)) code from account_categories where deleted_at is null and upper(trim(code)) <> 'C' and (account_type ilike 'bank%' or account_type ilike 'cash%')`;
}
