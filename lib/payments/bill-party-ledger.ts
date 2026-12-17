type LedgerParts<T> = { id: (ledger: T) => string | null | undefined; /** account-master ids of the same account */ accountIds?: (ledger: T) => unknown[]; code: (ledger: T) => string; name: (ledger: T) => string };

/**
 * The account the bill itself was posted to (supplier of a purchase, customer of a sale). It is never guessed: first the account ids saved on the
 * bill, then the exact account number, then the exact name, then a number / name that contains it. Nothing found = null, and no payment can be entered.
 */
export function findPartyLedger<T>(ledgers: T[], bill: { ids: unknown[]; codes: unknown[]; names: unknown[] }, read: LedgerParts<T>): T | null {
  const text = (value: unknown) => String(value ?? "").trim().toLowerCase();
  const real = (values: unknown[]) => values.map(text).filter((value) => value && value !== "-" && value !== "—");
  for (const id of real(bill.ids)) {
    const found = ledgers.find((ledger) => text(read.id(ledger)) === id);
    if (found) return found;
  }
  for (const id of real(bill.ids)) {
    const found = ledgers.find((ledger) => read.id(ledger) && (read.accountIds?.(ledger) ?? []).map(text).includes(id));
    if (found) return found;
  }
  const codes = real(bill.codes), names = real(bill.names);
  const usable = ledgers.filter((ledger) => read.id(ledger));
  return usable.find((ledger) => codes.includes(text(read.code(ledger))))
    ?? usable.find((ledger) => names.includes(text(read.name(ledger))))
    ?? usable.find((ledger) => codes.some((code) => code.length >= 4 && text(read.code(ledger)).includes(code)))
    ?? usable.find((ledger) => names.some((name) => name.length >= 4 && text(read.name(ledger)).includes(name)))
    ?? null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The bill names its ledger but this user's account list does not hold it (another branch): the server checks the id before anything is posted. */
export function savedPartyLedger(ids: unknown[], no: unknown, name: unknown) {
  const id = ids.map((value) => String(value ?? "").trim()).find((value) => UUID.test(value));
  return id ? { id, code: String(no ?? ""), name: String(name ?? "") } : null;
}
