/**
 * Bank Roznamcha report membership, matching the owner-approved PRs #858/#860.
 * This module only reads account metadata and classifies existing report entries.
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

const BANK_ACCOUNT_CATEGORIES = ["B", "B/C"] as const;
const EMPTY_CODES: ReadonlySet<string> = new Set();
export const BANK_REPORT_PAGE_SIZE = 200;

/** Original PostgreSQL predicate, extracted without changing its semantics. */
export function bankReportPgCondition<T>(sql: (strings: TemplateStringsArray) => T): T {
  return sql`(
    (
      e.entry_category = 'bank'
      or e.journal_no ilike 'BNK-%'
      or e.voucher_no ilike 'BR-%'
      or e.voucher_no ilike 'BP-%'
      or exists (
        select 1 from public.roznamcha_lines bkl
        join public.ledgers bklg on bklg.id = bkl.ledger_id
        where bkl.roznamcha_entry_id = e.id and (bklg.name ilike '%bank%' or bklg.code ilike '%bank%' or bklg.code ilike '%bnk%')
      )
      -- a payment that moves money through a Bank-category account (Account Master category 'B'),
      -- e.g. a Purchase / Sales payment paid from the company's bank account
      or exists (
        select 1 from public.roznamcha_lines bkl2
        join public.enterprise_accounts bkea on bkea.code = bkl2.account_number and bkea.deleted_at is null
        where bkl2.roznamcha_entry_id = e.id and bkea.category in ('B', 'B/C')
      )
    )
    and e.source_module is distinct from 'cash_entry'
    and e.entry_category is distinct from 'shipping'
  )`;
}

function isExcluded(entry: BankReportEntry): boolean {
  // SQL IS DISTINCT FROM also permits NULL; a plain neq filter does not.
  return entry.source_module === "cash_entry" || entry.entry_category === "shipping";
}

export function isBankReportEntry(entry: BankReportEntry, bankAccountCodes: ReadonlySet<string>): boolean {
  if (isExcluded(entry)) return false;
  if (entry.entry_category === "bank" || /^BNK-/i.test(entry.journal_no ?? "") || /^(BR-|BP-)/i.test(entry.voucher_no ?? "")) return true;
  return (entry.roznamcha_lines ?? []).some((line) => {
    const name = line.ledgers?.name ?? "";
    const code = line.ledgers?.code ?? "";
    return /bank/i.test(name) || /bank|bnk/i.test(code) ||
      (line.account_number != null && bankAccountCodes.has(line.account_number));
  });
}

type PageResult<T> = {
  data: T[] | null;
  count: number | null;
  error: { message: string } | null;
};

/**
 * Page through a deterministically ordered, count: "exact" query.
 * The Data API can cap the returned rows even when the requested range is
 * larger. Advance by the actual number received, not the requested page size,
 * and fail rather than silently report incorrect totals on a partial response.
 */
export async function readBankReportPages<T>(
  load: (from: number, to: number) => PromiseLike<PageResult<T>>
): Promise<T[]> {
  const rows: T[] = [];
  let expectedCount: number | undefined;
  for (;;) {
    const { data, count, error } = await load(rows.length, rows.length + BANK_REPORT_PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || count == null || (expectedCount != null && count !== expectedCount) || count < rows.length + data.length) {
      throw new Error("Incomplete Bank Roznamcha report query");
    }
    expectedCount = count;
    rows.push(...data);
    if (rows.length === count) return rows;
    if (!data.length) throw new Error("Incomplete Bank Roznamcha report query");
  }
}

type BankAccountQuery = {
  select(columns: string, options: { count: "exact" }): BankAccountQuery;
  in(column: string, values: readonly string[]): BankAccountQuery;
  is(column: string, value: null): BankAccountQuery;
  order(column: string, options: { ascending: boolean }): BankAccountQuery;
  range(from: number, to: number): PromiseLike<PageResult<{ code: string }>>;
};
export type BankAccountClient = {
  from(table: "enterprise_accounts"): BankAccountQuery;
};

/**
 * Match the SQL join exactly: enterprise_accounts.code = line.account_number,
 * active rows only, category B or B/C. Query only codes from already-authorized
 * entries, using their existing API client (no new privileged client or RPC).
 * Chunk the lookup to keep URLs bounded; no account data is returned to users.
 */
export async function filterBankReportEntries<T extends BankReportEntry>(
  entries: readonly T[],
  client: BankAccountClient
): Promise<T[]> {
  const codes = [...new Set(entries
    .filter((entry) => !isExcluded(entry) && !isBankReportEntry(entry, EMPTY_CODES))
    .flatMap((entry) => (entry.roznamcha_lines ?? []).map((line) => line.account_number))
    .filter((code): code is string => code != null))];

  const bankAccountCodes = new Set<string>();
  for (let i = 0; i < codes.length; i += 100) {
    const query = client.from("enterprise_accounts")
      .select("code", { count: "exact" })
      .in("code", codes.slice(i, i + 100))
      .in("category", BANK_ACCOUNT_CATEGORIES)
      .is("deleted_at", null)
      .order("id", { ascending: true });
    const matches = await readBankReportPages<{ code: string }>((from, to) => query.range(from, to));
    for (const account of matches) bankAccountCodes.add(account.code);
  }
  // Filter whole vouchers, retaining every original line and its debit/credit.
  return entries.filter((entry) => isBankReportEntry(entry, bankAccountCodes));
}
