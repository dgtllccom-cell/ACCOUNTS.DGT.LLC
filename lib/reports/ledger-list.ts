/** One account of the ledger's first page. */
export type AccountLedger = {
  /** ledger ids of the account, joined: what the statement is opened with */ value: string;
  code: string; manualNo: string; name: string; type: string; branch: string; country: string; currency: string; creditNormal: boolean;
  first: string; last: string; debit: number; credit: number; /** on the account's normal side */ balance: number;
};
/** The figure in dollars at the daily rate (units per 1 USD); null when the currency has no rate. */
export function usdOf(v: number, currency: string, rates: Record<string, number>): number | null {
  const rate = currency.toUpperCase() === "USD" ? 1 : rates[currency.toUpperCase()];
  return rate > 0 ? Math.round((v / rate) * 100) / 100 : null;
}

const hasBalance = (a: AccountLedger) => Math.abs(Number(a.balance) || 0) >= 0.005;
const hasEntries = (a: AccountLedger) => (Number(a.debit) || 0) !== 0 || (Number(a.credit) || 0) !== 0 || Boolean(a.first || a.last);

/**
 * The ledger's first page (owner rule 1-Jan-2027): accounts that carry a DR / CR balance first, then accounts that had entries
 * but stand at zero now; accounts without any entry are left out (they are still found and opened from the account search).
 * The order inside each group is kept. `hidden` is how many were left out.
 */
export function orderLedgerList(rows: AccountLedger[]): { rows: AccountLedger[]; hidden: number } {
  const withBalance = rows.filter(hasBalance);
  const settled = rows.filter((a) => !hasBalance(a) && hasEntries(a));
  return { rows: [...withBalance, ...settled], hidden: rows.length - withBalance.length - settled.length };
}
