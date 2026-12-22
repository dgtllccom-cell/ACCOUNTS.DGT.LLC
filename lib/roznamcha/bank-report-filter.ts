/**
 * Read-only Bank Roznamcha classification shared by fallback reporting.
 * PostgreSQL uses the equivalent EXISTS clauses in reports/route.ts.
 */
export type BankReportLine = {
  account_number?: string | null;
  ledgers?: { name?: string | null; code?: string | null } | null;
};
export type BankReportEntry = {
  entry_category?: string | null;
  source_module?: string | null;
  journal_no?: string | null;
  voucher_no?: string | null;
  roznamcha_lines?: BankReportLine[] | null;
};

export function isBankReportEntry(entry: BankReportEntry, bankAccountCodes: ReadonlySet<string>): boolean {
  if (entry.source_module === "cash_entry" || entry.entry_category === "shipping") return false;
  if (entry.entry_category === "bank" || /^BNK-/i.test(entry.journal_no ?? "") || /^(BR-|BP-)/i.test(entry.voucher_no ?? "")) return true;
  return (entry.roznamcha_lines ?? []).some((line) => {
    const name = line.ledgers?.name ?? "";
    const code = line.ledgers?.code ?? "";
    return /bank/i.test(name) || /bank|bnk/i.test(code) ||
      (line.account_number != null && bankAccountCodes.has(line.account_number));
  });
}
