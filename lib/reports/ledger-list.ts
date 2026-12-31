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
