import { postingView, type PostingView } from "@/lib/roznamcha/posting-view";
import { accountReach, savedContacts, type AccountReach } from "@/lib/accounts/account-contact";
import { sqlInvestmentAccountVisible, sqlInvestmentAccountReadable, filterInvestmentRows } from "@/lib/investment/access";
import { LEDGER_BILL_TABLES, ledgerBillMatches, ledgerBillSource, ledgerSerialVisibility, projectLedgerBill, restrictLedgerBillCurrency } from "@/lib/reports/detailed-ledger-source";
import { ledgerBillNo, ledgerEntryCategory, type LedgerEntryCategory } from "@/lib/reports/ledger-line-details";
import type { LedgerBill } from "@/lib/reports/detailed-ledger-source";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { applyDailyRatesToLines } from "@/lib/roznamcha/daily-usd-rate";
import { sqlHierarchyScopeCondition } from "@/lib/api/scope-middleware";
import { allowedRowDomains, sessionDomainFilter } from "@/lib/permissions/domain-scope";
import { withReadPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { lookupApprovedDictionary, trustedStoredTranslation } from "@/lib/i18n/localize-records";
import { isUuid } from "@/lib/utils";
import { resolveLedgerIds } from "@/lib/db/account-refs";
import { matchedReversalPairEntryIds } from "@/lib/roznamcha/reversal-pairs";
import { grantedLedgerIds } from "@/lib/ledger-access/service";

export type LedgerReportScope = "super_admin" | "country" | "branch";

export type LedgerLookupRow = {
  ledgerId: string;
  ledgerCode: string;
  ledgerName: string;
  ledgerCurrency: string;
  normalBalance: "debit" | "credit";
  isActive: boolean;
  currentBalance: number;
  debitTotal: number;
  creditTotal: number;
  scope: string;
  countryId: string | null;
  countryName: string | null;
  countryBranchId: string | null;
  countryBranchName: string | null;
  countryBranchCode?: string | null;
  cityBranchId: string | null;
  cityBranchName: string | null;
  cityBranchCode?: string | null;
  branchCode?: string | null;
  accountId: string | null;
  accountCode: string | null;
  rawAccountCode?: string | null;
  manualReferenceNumber?: string | null;
  customerNumber?: string | null;
  countrySerialNumber?: string | null;
  branchSerialNumber?: string | null;
  accountName: string | null;
  accountKind: string | null;
  /** Human account category name from account_categories (e.g. "Sales", "Purchases & Sales / Trading"); null for legacy accounts. */
  accountCategory?: string | null;
  companyId: string | null;
  companyName: string | null;
  stateId?: string | null;
  stateName: string | null;
  cityId?: string | null;
  cityName: string | null;
  address: string | null;
  contacts?: any;
  /** Shared account card (Cash Entry picker and other account pickers): the account's own saved contact / address, else its
   *  linked customer's; the account status. Saved values only. */
  accountPhone?: string | null;
  accountEmail?: string | null;
  accountAddress?: string | null;
  accountStatus?: string | null;
  /** WhatsApp, phone and e-mail of the holder, ready to open */
  accountReach?: AccountReach | null;
  createdAt?: string | null;
};

export type LedgerStatementLine = {
  category?: LedgerEntryCategory;
  billNo?: string | null;
  entryDate: string;
  sourceTable: "ledger_posting_batches" | "roznamcha_entries";
  sourceId: string;
  referenceNo: string | null;
  description: string | null;
  createdById: string | null;
  createdByName: string | null;
  debit: number;
  credit: number;
  currency: string;
  usdRate: number;
  usdAmount: number;
  createdAt: string;
  runningBalance: number;
  superAdminSerialNo?: string | null;
  countrySerialNo?: string | null;
  branchSerialNo?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  createdByCode?: string | null;
  entrySerialNo?: string | null;
  bill?: LedgerBill | null;
  posting?: PostingView | null;
};

function toNumber(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function unique<T>(values: Array<T | null | undefined>): T[] {
  return [...new Set(values.filter((v): v is T => v !== null && v !== undefined))];
}

type TranslationRow = {
  record_table: string;
  record_id: string;
  field_name: string;
  original_text: string;
  original_language_code: string;
  english_text: string | null;
  arabic_text: string | null;
  urdu_text: string | null;
  persian_text: string | null;
  pashto_text: string | null;
};

type CardCustomer = { id: string; mobile: string | null; whatsapp: string | null; email: string | null; address: string | null };

/**
 * Phone, e-mail, address and status for the shared account card: what the account itself saved (its contacts, its full
 * address), otherwise what its linked customer saved. Nothing is derived or invented — an empty field stays empty.
 */
function accountCardDetails(enterpriseAccount: any, customer: CardCustomer | null | undefined, country?: { phone_code?: string | null; iso2?: string | null } | null) {
  const contacts = savedContacts(enterpriseAccount?.contacts);
  const pick = (types: string[]) =>
    contacts.find((c) => types.includes(String(c?.type || "").toLowerCase()) && String(c?.value || "").trim())?.value?.trim() || null;
  const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    accountPhone: pick(["mobile", "phone", "whatsapp", "landline", "office"]) || clean(customer?.mobile) || clean(customer?.whatsapp),
    accountEmail: pick(["email"]) || clean(customer?.email),
    accountAddress: clean(enterpriseAccount?.full_address) || clean(customer?.address),
    accountStatus: clean(enterpriseAccount?.status),
    accountReach: accountReach(enterpriseAccount?.contacts, customer, country)
  };
}

function translationKey(table: string, id: string, field: string) {
  return `${table}|${id}|${field}`;
}

async function loadTranslations(input: {
  supabase: any;
  language: SupportedLanguage;
  targets: Array<{ table: string; id: string; field: string }>;
}): Promise<Map<string, string>> {
  if (input.targets.length === 0) return new Map();

  const validTargets = input.targets.filter((t) => isUuid(t.id));
  if (validTargets.length === 0) return new Map();

  const CHUNK_SIZE = 100;
  let allData: any[] = [];

  // record_translations sits over per-language base tables with RLS gated on
  // auth.uid()/is_super_admin(), always NULL under this app's temp-session bootstrap —
  // same root cause already documented on LedgerReportService.listLedgers above. The
  // Supabase "admin" client silently returns zero translation rows here, which the
  // catch-and-fall-back-to-English below quietly absorbed as "no translation available"
  // instead of "the read was blocked". Try direct Postgres first (bypasses RLS), and
  // only fall back to the Supabase client when DATABASE_URL isn't configured.
  // Pure read, so the shared pooled connection (withReadPg) applies instead of
  // paying a fresh-connection cost on every call.
  const viaPg = await withReadPg(async (sql) => {
    const rows: any[] = [];
    for (let i = 0; i < validTargets.length; i += CHUNK_SIZE) {
      const chunk = validTargets.slice(i, i + CHUNK_SIZE);
      const chunkIds = chunk.map((t) => t.id);
      const chunkTables = Array.from(new Set(chunk.map((t) => t.table)));
      const chunkFields = Array.from(new Set(chunk.map((t) => t.field)));
      const chunkRows = await sql`
        select record_table, record_id, field_name, original_text, english_text,
               urdu_text, arabic_text, persian_text, pashto_text,
               translation_status, translated_by_engine, source::text as source, corrected_by
        from public.record_translations
        where record_table = any(${chunkTables}::text[])
          and record_id = any(${chunkIds}::uuid[])
          and field_name = any(${chunkFields}::text[])
          and deleted_at is null
      `;
      rows.push(...(chunkRows as any[]));
    }
    return rows;
  });

  if (viaPg) {
    allData = viaPg;
  } else {
    for (let i = 0; i < validTargets.length; i += CHUNK_SIZE) {
      const chunk = validTargets.slice(i, i + CHUNK_SIZE);
      const chunkIds = chunk.map((t) => t.id);
      const chunkTables = Array.from(new Set(chunk.map((t) => t.table)));
      const chunkFields = Array.from(new Set(chunk.map((t) => t.field)));

      const { data, error } = await input.supabase
        .from("record_translations")
        .select(
          "record_table, record_id, field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source, corrected_by"
        )
        .in("record_table", chunkTables)
        .in("record_id", chunkIds)
        .in("field_name", chunkFields)
        .is("deleted_at", null);

      if (error) throw new Error(error.message);
      if (data) allData = allData.concat(data);
    }
  }

  const map = new Map<string, string>();
  for (const row of (allData ?? []) as TranslationRow[]) {
    const raw = (row.original_text ?? "").trim();
    // the central trust rule (lib/i18n/localize-records.ts): an approved translation, or a clean rendering of English text — never
    // an unverified machine re-spelling of a name or of text typed in Urdu / Pashto ("Namt Allah Brwkr" for "نعمت اللہ بروکر")
    let resolved = trustedStoredTranslation(row.record_table, row.field_name, raw, row as any, input.language) ?? "";

    if (!resolved) {
      const dictVal = await lookupApprovedDictionary(row.record_table, raw, input.language);
      if (dictVal) resolved = dictVal;
    }

    // no approved translation: the saved text itself
    if (!resolved && input.language === "en") resolved = raw;
    if (resolved) map.set(translationKey(row.record_table, row.record_id, row.field_name), resolved);
  }

  return map;
}

/** Owner rule 1-Jan-2027: the account belongs to the login's own city branch, or — for a login with no city branch — to its own
 * country branch / country. Such an account's statement is shown whole. */
export function accountOwnedBySession(
  session: { cityBranchIds?: string[] | null; countryBranchIds?: string[] | null; countryIds?: string[] | null },
  account: { cityBranchId?: string | null; countryBranchId?: string | null; countryId?: string | null },
): boolean {
  const city = session.cityBranchIds ?? [], main = session.countryBranchIds ?? [], countries = session.countryIds ?? [];
  if (city.length) return Boolean(account.cityBranchId && city.includes(account.cityBranchId));
  if (main.length) return Boolean((account.countryBranchId && main.includes(account.countryBranchId)));
  return Boolean(countries.length && account.countryId && countries.includes(account.countryId));
}

function applySessionScopeFilter(query: any, session: ErpSession) {
  if (session.isSuperAdmin) return query;

  const conditions: string[] = [];
  if (session.cityBranchIds && session.cityBranchIds.length > 0) {
    conditions.push(`city_branch_id.in.(${session.cityBranchIds.join(",")})`);
  }
  if (session.countryBranchIds && session.countryBranchIds.length > 0) {
    conditions.push(`country_branch_id.in.(${session.countryBranchIds.join(",")})`);
  }
  if (session.countryIds && session.countryIds.length > 0) {
    conditions.push(`country_id.in.(${session.countryIds.join(",")})`);
  }

  if (conditions.length > 0) {
    return query.or(conditions.join(","));
  }

  // No known scope => nothing.
  return query.eq("id", "00000000-0000-0000-0000-000000000000");
}

type ListLedgersInput = {
  session: ErpSession;
  reportScope: LedgerReportScope;
  ledgerId?: string | string[] | null;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  limit?: number;
  language?: SupportedLanguage | null;
  includeAllScopes?: boolean;
};

export class LedgerReportService {
  // `ledgers` (and the account/branch/company lookup tables it joins against) have
  // scoped RLS gated on auth.uid()/is_super_admin(), which is always NULL under this
  // app's temp-session bootstrap (no real Supabase Auth JWT) — so the Supabase "admin"
  // client silently returns zero rows here even for a real super admin session
  // (confirmed live: Ledger General Report showed "0 ledgers" despite 3 real ledgers
  // existing in the DB). Reads go through a direct Postgres connection (DATABASE_URL,
  // via withLocalPg — same proven bypass as goods-repository.ts/banks-repository.ts)
  // when available, falling back to the Supabase client otherwise.
  async listLedgers(input: ListLedgersInput): Promise<LedgerLookupRow[]> {
    // `ledgerId` may carry what the screen shows (the account number "ACC-000080", an
    // account / ledger code) — the uuid casts below turned that into a 500. Map such
    // references to ledger ids first; the session scope below still decides what is visible.
    if (input.ledgerId) {
      const refs = Array.isArray(input.ledgerId) ? input.ledgerId : [input.ledgerId];
      if (refs.some((ref) => !isUuid(ref))) {
        const ledgerIds = await resolveLedgerIds(refs);
        if (!ledgerIds.length) return [];
        input = { ...input, ledgerId: ledgerIds };
      }
    }
    // Pure read (query builder only, no writes/transactions) — use the shared
    // pooled connection instead of paying withLocalPg's fresh-connection setup
    // cost on every account search/lookup call (measured 7-12s per call before
    // this change, dominated by connection overhead against the remote pooler).
    const viaPg = await withReadPg((sql) => this.listLedgersViaPg(sql, input));
    if (viaPg) return viaPg;
    const rows = await filterInvestmentRows(input.session, "ledger", await this.listLedgersViaSupabase(input), (r) => r.ledgerId);
    // The Postgres path filters by operational domain in SQL; this fallback must give the same answer.
    const domains = allowedRowDomains(input.session);
    if (!domains) return rows;
    if (!rows.length) return rows;
    const admin = createSupabaseAdminClient() as any;
    const { data: led } = await admin.from("ledgers").select("id, enterprise_account_id").in("id", rows.map((r) => r.ledgerId));
    const entByLedger = new Map<string, string | null>((led ?? []).map((l: any) => [l.id, l.enterprise_account_id ?? null]));
    const entIds = [...new Set([...entByLedger.values()].filter(Boolean))] as string[];
    const { data: ents } = entIds.length ? await admin.from("enterprise_accounts").select("id, operational_domain").in("id", entIds) : { data: [] };
    const dom = new Map<string, string>((ents ?? []).map((d: any) => [d.id, d.operational_domain ?? "business"]));
    return rows.filter((r) => { const e = entByLedger.get(r.ledgerId); return !e || domains.includes(dom.get(e) ?? "business"); });
  }

  private async listLedgersViaPg(sql: any, input: ListLedgersInput): Promise<LedgerLookupRow[]> {
    const limit = Math.max(1, Math.min(input.limit ?? 250, 3000));
    const { session } = input;

    // One scope rule (sessionSqlScope) — see journal-report-service for why the OR form leaked.
    const scopeCond = sqlHierarchyScopeCondition(sql, session, "");

    const ledgerIdList = input.ledgerId ? (Array.isArray(input.ledgerId) ? input.ledgerId : [input.ledgerId]) : null;

    const idCond = ledgerIdList ? sql`id = ANY(${ledgerIdList}::uuid[])` : sql`true`;
    const countryCond = input.countryId ? sql`country_id = ${input.countryId}` : sql`true`;
    const countryBranchCond = input.countryBranchId ? sql`country_branch_id = ${input.countryBranchId}` : sql`true`;
    const cityBranchCond = input.cityBranchId ? sql`city_branch_id = ${input.cityBranchId}` : sql`true`;

    const scopeTabCond =
      !ledgerIdList && !input.includeAllScopes
        ? input.reportScope === "country"
          ? sql`scope != 'super_admin'`
          : input.reportScope === "branch"
            ? sql`scope = 'city_branch'`
            : sql`true`
        : sql`true`;

    // Shipping-only login: restrict to ONLY the ledgers reachable through its own clearing agent's
    // shipping records. It must never receive the shared party's unrelated business ledger.
    const shippingCond = session.isShippingScoped
      ? sql`id IN (
          SELECT ledger_id FROM public.shipping_line_records
           WHERE ledger_id IS NOT NULL AND deleted_at IS NULL AND clearing_agent_id = ANY(${session.clearingAgentIds ?? []}::uuid[])
          UNION
          SELECT ledger_id FROM public.shipping_bl_records
           WHERE ledger_id IS NOT NULL AND deleted_at IS NULL AND clearing_agent_id = ANY(${session.clearingAgentIds ?? []}::uuid[])
        )`
      : sql`true`;

    // Business ↔ Shipping Line separation: a ledger belongs to the operational domain of its enterprise account (legacy
    // account-only ledgers are Business). A single-domain login never lists the other domain's ledgers.
    const allowedDomains = allowedRowDomains(session);
    const domainCond = allowedDomains
      ? sql`(coalesce((SELECT ea.operational_domain FROM public.enterprise_accounts ea WHERE ea.id = ledgers.enterprise_account_id), 'business') = ANY(${allowedDomains}::text[])
          OR ${sqlInvestmentAccountReadable(sql, session, "ledgers.enterprise_account_id")})`
      : sql`true`;

    const ledgerRows = await sql`
      SELECT id, scope, country_id, country_branch_id, city_branch_id, account_id, enterprise_account_id,
             code, name, currency, normal_balance, current_balance, debit_total, credit_total, is_active, created_at
      FROM public.ledgers
      WHERE deleted_at IS NULL AND ${scopeCond} AND ${idCond} AND ${countryCond} AND ${countryBranchCond} AND ${cityBranchCond} AND ${scopeTabCond} AND ${shippingCond} AND ${domainCond}
        AND ${sqlInvestmentAccountVisible(sql, session, "ledgers.enterprise_account_id")}
      ORDER BY code ASC
      LIMIT ${limit}
    `;

    const rows = ledgerRows as Array<{
      id: string;
      scope: string;
      country_id: string | null;
      country_branch_id: string | null;
      city_branch_id: string | null;
      account_id: string | null;
      enterprise_account_id: string | null;
      code: string;
      name: string;
      currency: string;
      normal_balance: "debit" | "credit" | null;
      current_balance: string | number | null;
      debit_total: string | number | null;
      credit_total: string | number | null;
      is_active: boolean | null;
      created_at: string | null;
    }>;

    const accountIds = unique(rows.map((r) => r.account_id));
    const enterpriseAccountIds = unique(rows.map((r) => r.enterprise_account_id));
    const countryIds = unique(rows.map((r) => r.country_id));
    const countryBranchIds = unique(rows.map((r) => r.country_branch_id));
    const cityBranchIds = unique(rows.map((r) => r.city_branch_id));

    const [accounts, enterpriseAccounts, countries, countryBranches, cityBranches] = await Promise.all([
      accountIds.length
        ? sql`SELECT id, code, name, kind, currency, company_id, created_at FROM public.accounts WHERE id = ANY(${accountIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([]),
      enterpriseAccountIds.length
        ? sql`SELECT id, code, account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number, name, kind, currency, contacts, company_id, created_at, full_address, status::text AS status, customer_id, category_id, category FROM public.enterprise_accounts WHERE id = ANY(${enterpriseAccountIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([]),
      countryIds.length
        ? sql`SELECT id, name, iso2, phone_code FROM public.countries WHERE id = ANY(${countryIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([]),
      countryBranchIds.length
        ? sql`SELECT id, name, code, state_province_id, city_id, address FROM public.country_branches WHERE id = ANY(${countryBranchIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([]),
      cityBranchIds.length
        ? sql`SELECT id, name, code, state_province_id, city_id, address FROM public.city_branches WHERE id = ANY(${cityBranchIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([])
    ]);

    const companyIds = unique([
      ...(accounts as any[]).map((a) => a.company_id),
      ...(enterpriseAccounts as any[]).map((a) => a.company_id)
    ]);
    const stateIds = unique([...(countryBranches as any[]).map((b) => b.state_province_id), ...(cityBranches as any[]).map((b) => b.state_province_id)]);
    const cityIds = unique([...(countryBranches as any[]).map((b) => b.city_id), ...(cityBranches as any[]).map((b) => b.city_id)]);

    const cardCustomerIds = unique((enterpriseAccounts as any[]).map((a) => a.customer_id));
    const [companies, states, cities, cardCustomers] = await Promise.all([
      companyIds.length ? sql`SELECT id, name FROM public.companies WHERE id = ANY(${companyIds}::uuid[]) AND deleted_at IS NULL` : Promise.resolve([]),
      stateIds.length ? sql`SELECT id, name FROM public.states_provinces WHERE id = ANY(${stateIds}::uuid[]) AND deleted_at IS NULL` : Promise.resolve([]),
      cityIds.length ? sql`SELECT id, name FROM public.cities WHERE id = ANY(${cityIds}::uuid[]) AND deleted_at IS NULL` : Promise.resolve([]),
      cardCustomerIds.length
        ? sql`SELECT id, mobile, whatsapp, email, address FROM public.customers WHERE id = ANY(${cardCustomerIds}::uuid[]) AND deleted_at IS NULL`
        : Promise.resolve([])
    ]);

    // Resolve each enterprise account's human category name (account_categories) for the report's Category column.
    const accountCategoryIds = unique((enterpriseAccounts as any[]).map((a) => a.category_id));
    const accountCategoryRows = accountCategoryIds.length
      ? await sql`SELECT id, name FROM public.account_categories WHERE id = ANY(${accountCategoryIds}::uuid[])`
      : [];
    const categoryNameById = new Map((accountCategoryRows as any[]).map((c) => [c.id, c.name]));
    for (const ea of enterpriseAccounts as any[]) {
      ea.category_name = ea.category_id ? (categoryNameById.get(ea.category_id) ?? null) : null;
    }

    const result = this.assembleLedgerRows(rows, {
      accounts: accounts as any[],
      enterpriseAccounts: enterpriseAccounts as any[],
      countries: countries as any[],
      countryBranches: countryBranches as any[],
      cityBranches: cityBranches as any[],
      companies: companies as any[],
      states: states as any[],
      cities: cities as any[],
      customers: cardCustomers as any[]
    });

    const language = input.language ?? null;
    if (!language) return result;
    return this.applyTranslations(result, language);
  }

  private assembleLedgerRows(
    rows: Array<{
      id: string;
      scope: string;
      country_id: string | null;
      country_branch_id: string | null;
      city_branch_id: string | null;
      account_id: string | null;
      enterprise_account_id: string | null;
      code: string;
      name: string;
      currency: string;
      normal_balance: "debit" | "credit" | null;
      current_balance: string | number | null;
      debit_total: string | number | null;
      credit_total: string | number | null;
      is_active: boolean | null;
      created_at: string | null;
    }>,
    lookups: {
      accounts: Array<{ id: string; code: string; name: string; kind: string; currency: string; company_id: string }>;
      enterpriseAccounts: Array<{
        id: string; code: string; account_number: string | null; manual_reference_number: string | null;
        customer_number: string | null; country_serial_number: string | null; branch_serial_number: string | null;
        name: string; kind: string; currency: string; contacts: any;
      }>;
      countries: Array<{ id: string; name: string }>;
      countryBranches: Array<{ id: string; name: string; code: string; state_province_id: string | null; city_id: string | null; address: string | null }>;
      cityBranches: Array<{ id: string; name: string; code: string; state_province_id: string | null; city_id: string | null; address: string | null }>;
      companies: Array<{ id: string; name: string }>;
      states: Array<{ id: string; name: string }>;
      cities: Array<{ id: string; name: string }>;
      customers?: CardCustomer[];
    }
  ): LedgerLookupRow[] {
    const cardCustomerById = new Map((lookups.customers ?? []).map((c) => [c.id, c]));
    const accountById = new Map(lookups.accounts.map((a) => [a.id, a]));
    const enterpriseAccountById = new Map(lookups.enterpriseAccounts.map((a) => [a.id, a]));
    const countryById = new Map(lookups.countries.map((c) => [c.id, c]));
    const countryBranchById = new Map(lookups.countryBranches.map((b) => [b.id, b]));
    const cityBranchById = new Map(lookups.cityBranches.map((b) => [b.id, b]));
    const companyById = new Map(lookups.companies.map((c) => [c.id, c]));
    const stateById = new Map(lookups.states.map((s) => [s.id, s]));
    const cityById = new Map(lookups.cities.map((c) => [c.id, c]));

    return rows.map((row) => {
      const enterpriseAccount = row.enterprise_account_id ? enterpriseAccountById.get(row.enterprise_account_id) ?? null : null;
      const legacyAccount = row.account_id ? accountById.get(row.account_id) ?? null : null;
      const account = enterpriseAccount ?? legacyAccount;
      const companyId = (enterpriseAccount as any)?.company_id ?? legacyAccount?.company_id ?? null;
      const company = companyId ? companyById.get(companyId) ?? null : null;
      const country = row.country_id ? countryById.get(row.country_id) ?? null : null;
      const countryBranch = row.country_branch_id ? countryBranchById.get(row.country_branch_id) ?? null : null;
      const cityBranch = row.city_branch_id ? cityBranchById.get(row.city_branch_id) ?? null : null;

      const branchStateId = cityBranch?.state_province_id ?? countryBranch?.state_province_id ?? null;
      const branchCityId = cityBranch?.city_id ?? countryBranch?.city_id ?? null;
      const stateName = branchStateId ? stateById.get(branchStateId)?.name ?? null : null;
      const cityName = branchCityId ? cityById.get(branchCityId)?.name ?? null : null;
      const address = cityBranch?.address ?? countryBranch?.address ?? null;

      return {
        ledgerId: row.id,
        ledgerCode: row.code,
        ledgerName: row.name,
        ledgerCurrency: row.currency,
        normalBalance: row.normal_balance ?? "debit",
        isActive: row.is_active !== false,
        currentBalance: toNumber(row.current_balance),
        debitTotal: toNumber(row.debit_total),
        creditTotal: toNumber(row.credit_total),
        scope: row.scope,
        countryId: row.country_id,
        countryName: country?.name ?? null,
        countryBranchId: row.country_branch_id,
        countryBranchName: countryBranch?.name ?? null,
        countryBranchCode: countryBranch?.code ?? null,
        cityBranchId: row.city_branch_id,
        cityBranchName: cityBranch?.name ?? null,
        cityBranchCode: cityBranch?.code ?? null,
        branchCode: cityBranch?.code ?? countryBranch?.code ?? null,
        accountId: row.enterprise_account_id ?? row.account_id,
        accountCode: enterpriseAccount?.account_number ?? account?.code ?? null,
        rawAccountCode: account?.code ?? null,
        manualReferenceNumber: enterpriseAccount?.manual_reference_number ?? null,
        customerNumber: enterpriseAccount?.customer_number ?? null,
        countrySerialNumber: enterpriseAccount?.country_serial_number ?? null,
        branchSerialNumber: enterpriseAccount?.branch_serial_number ?? null,
        accountName: account?.name ?? null,
        accountKind: (account as any)?.kind ?? null,
        accountCategory: (enterpriseAccount as any)?.category_name ?? (enterpriseAccount as any)?.category ?? null,
        companyId: companyId,
        companyName: company?.name ?? null,
        stateId: branchStateId,
        stateName,
        cityId: branchCityId,
        cityName,
        address,
        contacts: enterpriseAccount?.contacts ?? null,
        ...accountCardDetails(enterpriseAccount, (enterpriseAccount as any)?.customer_id ? cardCustomerById.get((enterpriseAccount as any).customer_id) : null, country as any),
        createdAt: (enterpriseAccount as any)?.created_at ?? (legacyAccount as any)?.created_at ?? row.created_at ?? null
      } as LedgerLookupRow;
    });
  }

  private async applyTranslations(result: LedgerLookupRow[], language: SupportedLanguage): Promise<LedgerLookupRow[]> {
    const supabase = createSupabaseAdminClient() as any;
    const targets: Array<{ table: string; id: string; field: string }> = [];
    for (const row of result) {
      if (row.countryId) targets.push({ table: "countries", id: row.countryId, field: "name" });
      if (row.countryBranchId) {
        targets.push({ table: "country_branches", id: row.countryBranchId, field: "name" });
        targets.push({ table: "country_branches", id: row.countryBranchId, field: "address" });
      }
      if (row.cityBranchId) {
        targets.push({ table: "city_branches", id: row.cityBranchId, field: "name" });
        targets.push({ table: "city_branches", id: row.cityBranchId, field: "address" });
      }
      if (row.companyId) targets.push({ table: "companies", id: row.companyId, field: "name" });
      if (row.stateId) targets.push({ table: "states_provinces", id: row.stateId, field: "name" });
      if (row.cityId) targets.push({ table: "cities", id: row.cityId, field: "name" });
      if (row.accountId) {
        targets.push({ table: "enterprise_accounts", id: row.accountId, field: "name" });
        targets.push({ table: "enterprise_accounts", id: row.accountId, field: "code" });
        targets.push({ table: "accounts", id: row.accountId, field: "name" });
        targets.push({ table: "accounts", id: row.accountId, field: "code" });
      }
      targets.push({ table: "ledgers", id: row.ledgerId, field: "name" });
    }

    let translations: Map<string, string>;
    try {
      translations = await loadTranslations({ supabase, language, targets });
    } catch {
      // Translations are a nice-to-have enrichment; if the lookup itself is blocked
      // (e.g. record_translations RLS), fall back to the original names rather than
      // failing the whole report.
      return result;
    }

    return result.map((row) => {
      const countryName =
        (row.countryId && translations.get(translationKey("countries", row.countryId, "name"))) || row.countryName;
      const countryBranchName =
        (row.countryBranchId &&
          translations.get(translationKey("country_branches", row.countryBranchId, "name"))) ||
        row.countryBranchName;
      const cityBranchName =
        (row.cityBranchId && translations.get(translationKey("city_branches", row.cityBranchId, "name"))) ||
        row.cityBranchName;
      const address =
        (row.cityBranchId && translations.get(translationKey("city_branches", row.cityBranchId, "address"))) ||
        (row.countryBranchId &&
          translations.get(translationKey("country_branches", row.countryBranchId, "address"))) ||
        row.address;
      const companyName =
        (row.companyId && translations.get(translationKey("companies", row.companyId, "name"))) || row.companyName;
      const stateName =
        (row.stateId && translations.get(translationKey("states_provinces", row.stateId, "name"))) || row.stateName;
      const cityName = (row.cityId && translations.get(translationKey("cities", row.cityId, "name"))) || row.cityName;

      let accountName = row.accountName;
      let accountCode = row.accountCode;
      if (row.accountId) {
        const nameEnterprise = translations.get(translationKey("enterprise_accounts", row.accountId, "name"));
        const codeEnterprise = translations.get(translationKey("enterprise_accounts", row.accountId, "code"));
        const nameLegacy = translations.get(translationKey("accounts", row.accountId, "name"));
        const codeLegacy = translations.get(translationKey("accounts", row.accountId, "code"));
        accountName = nameEnterprise || nameLegacy || accountName;
        accountCode = codeEnterprise || codeLegacy || accountCode;
      }

      const ledgerName = translations.get(translationKey("ledgers", row.ledgerId, "name")) || row.ledgerName;

      return { ...row, countryName, countryBranchName, cityBranchName, address, companyName, stateName, cityName, accountName, accountCode, ledgerName };
    });
  }

  private async listLedgersViaSupabase(input: ListLedgersInput): Promise<LedgerLookupRow[]> {
    const supabase = createSupabaseAdminClient() as any;
    const limit = Math.max(1, Math.min(input.limit ?? 250, 3000));

    let q = supabase
      .from("ledgers")
      .select(
        "id, scope, country_id, country_branch_id, city_branch_id, account_id, enterprise_account_id, code, name, currency, normal_balance, current_balance, debit_total, credit_total, is_active, created_at, deleted_at"
      )
      .is("deleted_at", null)
      .order("code", { ascending: true })
      .limit(limit);

    q = applySessionScopeFilter(q, input.session);

    if (input.ledgerId) {
      if (Array.isArray(input.ledgerId)) {
        q = q.in("id", input.ledgerId);
      } else {
        q = q.eq("id", input.ledgerId);
      }
    }
    if (input.countryId) q = q.eq("country_id", input.countryId);
    if (input.countryBranchId) q = q.eq("country_branch_id", input.countryBranchId);
    if (input.cityBranchId) q = q.eq("city_branch_id", input.cityBranchId);

    // Report scope tabs (viewer convenience). Super Admin report is the global view:
    // it must include country/main-branch/city-branch ledgers too, while the
    // session scope above still enforces real access control for non-super users.
    // When fetching a single ledger by id, never hide it via report-scope filtering.
    if (!input.ledgerId && !input.includeAllScopes) {
      if (input.reportScope === "country") q = q.neq("scope", "super_admin");
      if (input.reportScope === "branch") q = q.eq("scope", "city_branch");
    }

    const { data: ledgers, error } = await q;
    if (error) throw new Error(error.message);

    const rows = (ledgers ?? []) as Array<{
      id: string;
      scope: string;
      country_id: string | null;
      country_branch_id: string | null;
      city_branch_id: string | null;
      account_id: string | null;
      enterprise_account_id: string | null;
      code: string;
      name: string;
      currency: string;
      normal_balance: "debit" | "credit" | null;
      current_balance: string | number | null;
      debit_total: string | number | null;
      credit_total: string | number | null;
      is_active: boolean | null;
      created_at: string | null;
    }>;

    const accountIds = unique(rows.map((r) => r.account_id));
    const enterpriseAccountIds = unique(rows.map((r) => r.enterprise_account_id));
    const countryIds = unique(rows.map((r) => r.country_id));
    const countryBranchIds = unique(rows.map((r) => r.country_branch_id));
    const cityBranchIds = unique(rows.map((r) => r.city_branch_id));

    const fetchInChunks = async (table: string, select: string, ids: (string | null | undefined)[]) => {
      let all: any[] = [];
      const CHUNK_SIZE = 100;
      const validIds = ids.filter(Boolean) as string[];
      for (let i = 0; i < validIds.length; i += CHUNK_SIZE) {
        const chunk = validIds.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase.from(table).select(select).in("id", chunk).is("deleted_at", null);
        if (error) throw new Error(error.message);
        if (data) all = all.concat(data);
      }
      return { data: all, error: null };
    };

    const [accountsRes, enterpriseAccountsRes, countriesRes, countryBranchesRes, cityBranchesRes] = await Promise.all([
      accountIds.length
        ? fetchInChunks("accounts", "id, code, name, kind, currency, company_id, created_at", accountIds)
        : Promise.resolve({ data: [], error: null }),
      enterpriseAccountIds.length
        ? fetchInChunks("enterprise_accounts", "id, code, account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number, name, kind, currency, contacts, company_id, created_at, full_address, status, customer_id, category_id, category", enterpriseAccountIds)
        : Promise.resolve({ data: [], error: null }),
      countryIds.length
        ? fetchInChunks("countries", "id, name, iso2, phone_code", countryIds)
        : Promise.resolve({ data: [], error: null }),
      countryBranchIds.length
        ? fetchInChunks("country_branches", "id, name, code, state_province_id, city_id, address", countryBranchIds)
        : Promise.resolve({ data: [], error: null }),
      cityBranchIds.length
        ? fetchInChunks("city_branches", "id, name, code, state_province_id, city_id, address", cityBranchIds)
        : Promise.resolve({ data: [], error: null })
    ]);

    if (accountsRes.error) throw new Error((accountsRes.error as any).message);
    if (enterpriseAccountsRes.error) throw new Error((enterpriseAccountsRes.error as any).message);
    if (countriesRes.error) throw new Error((countriesRes.error as any).message);
    if (countryBranchesRes.error) throw new Error((countryBranchesRes.error as any).message);
    if (cityBranchesRes.error) throw new Error((cityBranchesRes.error as any).message);

    const accounts = (accountsRes.data ?? []) as Array<{
      id: string;
      code: string;
      name: string;
      kind: string;
      currency: string;
      company_id: string;
      created_at?: string | null;
    }>;
    const enterpriseAccounts = (enterpriseAccountsRes.data ?? []) as Array<{
      id: string;
      code: string;
      account_number: string | null;
      manual_reference_number: string | null;
      customer_number: string | null;
      country_serial_number: string | null;
      branch_serial_number: string | null;
      name: string;
      kind: string;
      currency: string;
      contacts: any;
      company_id?: string | null;
      created_at?: string | null;
    }>;
    const countries = (countriesRes.data ?? []) as Array<{ id: string; name: string }>;
    const countryBranches = (countryBranchesRes.data ?? []) as Array<{
      id: string;
      name: string;
      code: string;
      state_province_id: string | null;
      city_id: string | null;
      address: string | null;
    }>;
    const cityBranches = (cityBranchesRes.data ?? []) as Array<{
      id: string;
      name: string;
      code: string;
      state_province_id: string | null;
      city_id: string | null;
      address: string | null;
    }>;

    const companyIds = unique([
      ...accounts.map((a) => a.company_id),
      ...enterpriseAccounts.map((a) => a.company_id)
    ]);
    const stateIds = unique([...countryBranches.map((b) => b.state_province_id), ...cityBranches.map((b) => b.state_province_id)]);
    const cityIds = unique([...countryBranches.map((b) => b.city_id), ...cityBranches.map((b) => b.city_id)]);

    const fallbackCustomerIds = unique(enterpriseAccounts.map((a: any) => a.customer_id));
    const [companiesRes, statesRes, citiesRes, customersRes] = await Promise.all([
      companyIds.length ? fetchInChunks("companies", "id, name", companyIds) : Promise.resolve({ data: [], error: null }),
      stateIds.length ? fetchInChunks("states_provinces", "id, name", stateIds) : Promise.resolve({ data: [], error: null }),
      cityIds.length ? fetchInChunks("cities", "id, name", cityIds) : Promise.resolve({ data: [], error: null }),
      fallbackCustomerIds.length ? fetchInChunks("customers", "id, mobile, whatsapp, email, address", fallbackCustomerIds) : Promise.resolve({ data: [], error: null })
    ]);
    const fallbackCustomerById = new Map(((customersRes.data ?? []) as CardCustomer[]).map((c) => [c.id, c]));

    // Resolve each enterprise account's human category name (account_categories) for the report's Category column.
    const accountCategoryIds = unique(enterpriseAccounts.map((a: any) => a.category_id));
    const accountCategoriesRes = accountCategoryIds.length
      ? await fetchInChunks("account_categories", "id, name", accountCategoryIds)
      : { data: [], error: null };
    const categoryNameById = new Map((((accountCategoriesRes as any).data ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]));
    for (const ea of enterpriseAccounts as any[]) {
      ea.category_name = ea.category_id ? (categoryNameById.get(ea.category_id) ?? null) : null;
    }

    if (companiesRes.error) throw new Error((companiesRes.error as any).message);
    if (statesRes.error) throw new Error((statesRes.error as any).message);
    if (citiesRes.error) throw new Error((citiesRes.error as any).message);

    const companies = (companiesRes.data ?? []) as Array<{ id: string; name: string }>;
    const states = (statesRes.data ?? []) as Array<{ id: string; name: string }>;
    const cities = (citiesRes.data ?? []) as Array<{ id: string; name: string }>;

    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const enterpriseAccountById = new Map(enterpriseAccounts.map((a) => [a.id, a]));
    const countryById = new Map(countries.map((c) => [c.id, c]));
    const countryBranchById = new Map(countryBranches.map((b) => [b.id, b]));
    const cityBranchById = new Map(cityBranches.map((b) => [b.id, b]));
    const companyById = new Map(companies.map((c) => [c.id, c]));
    const stateById = new Map(states.map((s) => [s.id, s]));
    const cityById = new Map(cities.map((c) => [c.id, c]));

    const result = rows.map((row) => {
      const enterpriseAccount = row.enterprise_account_id
        ? enterpriseAccountById.get(row.enterprise_account_id) ?? null
        : null;
      const legacyAccount = row.account_id ? accountById.get(row.account_id) ?? null : null;
      const account = enterpriseAccount ?? legacyAccount;
      const company = legacyAccount?.company_id ? companyById.get(legacyAccount.company_id) ?? null : null;
      const country = row.country_id ? countryById.get(row.country_id) ?? null : null;
      const countryBranch = row.country_branch_id ? countryBranchById.get(row.country_branch_id) ?? null : null;
      const cityBranch = row.city_branch_id ? cityBranchById.get(row.city_branch_id) ?? null : null;

      const branchStateId = cityBranch?.state_province_id ?? countryBranch?.state_province_id ?? null;
      const branchCityId = cityBranch?.city_id ?? countryBranch?.city_id ?? null;
      const stateName = branchStateId ? stateById.get(branchStateId)?.name ?? null : null;
      const cityName = branchCityId ? cityById.get(branchCityId)?.name ?? null : null;
      const address = cityBranch?.address ?? countryBranch?.address ?? null;

      return {
        ledgerId: row.id,
        ledgerCode: row.code,
        ledgerName: row.name,
        ledgerCurrency: row.currency,
        normalBalance: row.normal_balance ?? "debit",
        isActive: row.is_active !== false,
        currentBalance: toNumber(row.current_balance),
        debitTotal: toNumber(row.debit_total),
        creditTotal: toNumber(row.credit_total),
        scope: row.scope,
        countryId: row.country_id,
        countryName: country?.name ?? null,
        countryBranchId: row.country_branch_id,
        countryBranchName: countryBranch?.name ?? null,
        cityBranchId: row.city_branch_id,
        cityBranchName: cityBranch?.name ?? null,
        accountId: row.enterprise_account_id ?? row.account_id,
        accountCode: enterpriseAccount?.account_number ?? account?.code ?? null,
        rawAccountCode: account?.code ?? null,
        manualReferenceNumber: enterpriseAccount?.manual_reference_number ?? null,
        customerNumber: enterpriseAccount?.customer_number ?? null,
        countrySerialNumber: enterpriseAccount?.country_serial_number ?? null,
        branchSerialNumber: enterpriseAccount?.branch_serial_number ?? null,
        accountName: account?.name ?? null,
        accountKind: (account as any)?.kind ?? null,
        accountCategory: (enterpriseAccount as any)?.category_name ?? (enterpriseAccount as any)?.category ?? null,
        companyId: legacyAccount?.company_id ?? null,
        companyName: company?.name ?? null,
        stateId: branchStateId,
        stateName,
        cityId: branchCityId,
        cityName,
        address,
        contacts: enterpriseAccount?.contacts ?? null,
        ...accountCardDetails(enterpriseAccount, (enterpriseAccount as any)?.customer_id ? fallbackCustomerById.get((enterpriseAccount as any).customer_id) : null, country as any),
        createdAt: row.created_at ?? null
      };
    });

    const language = input.language ?? null;
    if (!language) return result;

    const targets: Array<{ table: string; id: string; field: string }> = [];
    for (const row of result) {
      if (row.countryId) targets.push({ table: "countries", id: row.countryId, field: "name" });
      if (row.countryBranchId) {
        targets.push({ table: "country_branches", id: row.countryBranchId, field: "name" });
        targets.push({ table: "country_branches", id: row.countryBranchId, field: "address" });
      }
      if (row.cityBranchId) {
        targets.push({ table: "city_branches", id: row.cityBranchId, field: "name" });
        targets.push({ table: "city_branches", id: row.cityBranchId, field: "address" });
      }
      if (row.companyId) targets.push({ table: "companies", id: row.companyId, field: "name" });
      if (row.stateId) targets.push({ table: "states_provinces", id: row.stateId, field: "name" });
      if (row.cityId) targets.push({ table: "cities", id: row.cityId, field: "name" });
      if (row.accountId) {
        // We support both legacy `accounts` and newer `enterprise_accounts` ledgers.
        // Load translations from both tables and resolve whichever exists.
        targets.push({ table: "enterprise_accounts", id: row.accountId, field: "name" });
        targets.push({ table: "enterprise_accounts", id: row.accountId, field: "code" });
        targets.push({ table: "accounts", id: row.accountId, field: "name" });
        targets.push({ table: "accounts", id: row.accountId, field: "code" });
      }
      // Ledger itself (fallback "economic name")
      targets.push({ table: "ledgers", id: row.ledgerId, field: "name" });
    }

    const translations = await loadTranslations({ supabase, language, targets });

    return result.map((row) => {
      const countryName =
        (row.countryId && translations.get(translationKey("countries", row.countryId, "name"))) || row.countryName;
      const countryBranchName =
        (row.countryBranchId &&
          translations.get(translationKey("country_branches", row.countryBranchId, "name"))) ||
        row.countryBranchName;
      const cityBranchName =
        (row.cityBranchId && translations.get(translationKey("city_branches", row.cityBranchId, "name"))) ||
        row.cityBranchName;
      const address =
        (row.cityBranchId && translations.get(translationKey("city_branches", row.cityBranchId, "address"))) ||
        (row.countryBranchId &&
          translations.get(translationKey("country_branches", row.countryBranchId, "address"))) ||
        row.address;
      const companyName =
        (row.companyId && translations.get(translationKey("companies", row.companyId, "name"))) || row.companyName;
      const stateName =
        (row.stateId && translations.get(translationKey("states_provinces", row.stateId, "name"))) || row.stateName;
      const cityName = (row.cityId && translations.get(translationKey("cities", row.cityId, "name"))) || row.cityName;

      // Account name/code: try enterprise_accounts first, then accounts, then keep original.
      let accountName = row.accountName;
      let accountCode = row.accountCode;
      if (row.accountId) {
        const nameEnterprise = translations.get(translationKey("enterprise_accounts", row.accountId, "name"));
        const codeEnterprise = translations.get(translationKey("enterprise_accounts", row.accountId, "code"));
        const nameLegacy = translations.get(translationKey("accounts", row.accountId, "name"));
        const codeLegacy = translations.get(translationKey("accounts", row.accountId, "code"));
        accountName = nameEnterprise || nameLegacy || accountName;
        accountCode = codeEnterprise || codeLegacy || accountCode;
      }

      const ledgerName = translations.get(translationKey("ledgers", row.ledgerId, "name")) || row.ledgerName;

      return {
        ...row,
        countryName,
        countryBranchName,
        cityBranchName,
        address,
        companyName,
        stateName,
        cityName,
        accountName,
        accountCode,
        ledgerName
      };
    });
  }

  async getLedgerStatement(input: {
    session: ErpSession;
    ledgerId: string | string[];
    fromDate: string;
    toDate: string;
    limit?: number;
    language?: SupportedLanguage | null;
    includeBillDetails?: boolean;
  }): Promise<{ header: LedgerLookupRow | null; lines: LedgerStatementLine[]; openingBalance: number; openingBalanceUsd?: number; onlyOwnEntries?: boolean }> {
    const supabase = createSupabaseAdminClient() as any;
    const limit = Math.max(1, Math.min(input.limit ?? 2000, 5000));

    const initialLedgerIds = Array.isArray(input.ledgerId) ? input.ledgerId : [input.ledgerId];
    if (initialLedgerIds.length === 0) return { header: null, lines: [], openingBalance: 0 };

    // Ensure ledger is accessible (session-scoped).
    const headerRows = await this.listLedgers({
      session: input.session,
      reportScope: "super_admin",
      ledgerId: initialLedgerIds,
      limit: 1,
      language: input.language ?? null
    });
    let header = headerRows[0] ?? null;
    // Owner rule 1-Jan-2027: another branch's / country's account may still be opened — it then shows only the entries the
    // login's own branch / country made on it (see ownAccount below), unless an approved ledger-access request says otherwise.
    let outOfScope = false;
    if (!header && !input.session.isSuperAdmin) {
      const anyRows = await this.listLedgers({
        session: { ...input.session, isSuperAdmin: true },
        reportScope: "super_admin",
        ledgerId: initialLedgerIds,
        limit: 1,
        language: input.language ?? null
      });
      header = anyRows[0] ?? null;
      outOfScope = Boolean(header);
    }
    if (!header) return { header: null, lines: [], openingBalance: 0 };

    // Shipping-only login: never expose Business activity. Business accounts return nothing,
    // shared ("both") accounts are served only by the domain-filtered Shipping statement
    // (/api/erp/shipping/account-access/[id]/statement), and sibling ledgers are not merged in.
    const shippingOnlySession = !input.session.isSuperAdmin && !(input.session.operationalDomains ?? ["business"]).some((d) => d === "business" || d === "both");
    if (shippingOnlySession) {
      const domRows = await withReadPg((sql: any) => sql`
        select ea.operational_domain from public.enterprise_accounts ea
        where ea.id = ${header.accountId ?? null} or ea.id = (select enterprise_account_id from public.ledgers where id = ${header.ledgerId} limit 1)
        limit 1`);
      const dom = (domRows as any)?.[0]?.operational_domain ?? "business";
      const granted = (await withReadPg((sql: any) => sql`select public.investment_account_readable(${input.session.userId}::uuid, ${header.accountId ?? null}::uuid) as ok`) as any)?.[0]?.ok;
      if (dom !== "shipping" && !granted) return { header: null, lines: [], openingBalance: 0 };
    }

    let siblingLedgerIds: string[] = [];
    if (header.accountId && !shippingOnlySession) {
      let qSib = supabase
        .from("ledgers")
        .select("id")
        .or(`account_id.eq.${header.accountId},enterprise_account_id.eq.${header.accountId}`)
        .is("deleted_at", null);
      if (!input.session.isSuperAdmin) {
        qSib = applySessionScopeFilter(qSib, input.session);
      }
      const { data: siblingLedgers } = await qSib;
      if (siblingLedgers) {
        siblingLedgerIds = siblingLedgers.map((l: any) => l.id);
      }
    }

    const targetLedgerIds = unique([
      // a human reference was already resolved into header.ledgerId by listLedgers above
      ...initialLedgerIds.filter((id) => isUuid(id)),
      header.ledgerId,
      header.accountId,
      ...siblingLedgerIds
    ].filter(Boolean)) as string[];

    let batchQuery = supabase
      .from("ledger_posting_lines")
      .select(
        "id, batch_id, description, debit, credit, currency, usd_rate, usd_amount, created_at, ledger_posting_batches!inner(entry_date, reference_no, created_by, city_branch_id, country_branch_id)"
      )
      .in("ledger_id", targetLedgerIds)
      .gte("ledger_posting_batches.entry_date", input.fromDate)
      .lte("ledger_posting_batches.entry_date", input.toDate)
      .order("created_at", { ascending: true })
      .limit(limit);

    const detailColumns = input.includeBillDetails
      ? ", entry_category, journal_no, reference_no, narration, source_module, source_transaction_type, source_transaction_id, source_reference_no, entry_serial_number, city_branch_transaction_serial, main_branch_transaction_serial"
      : "";
    let rozQuery = supabase
      .from("roznamcha_lines")
      .select(
        `id, roznamcha_entry_id, description, debit, credit, currency, usd_rate, usd_amount${input.includeBillDetails ? ", entry_serial_number" : ""}, roznamcha_entries!inner(entry_date, voucher_no, created_by, created_at, city_branch_id, country_branch_id, country_id, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number${detailColumns})`
      )
      .in("ledger_id", targetLedgerIds)
      .gte("roznamcha_entries.entry_date", input.fromDate)
      .lte("roznamcha_entries.entry_date", input.toDate)
      .is("roznamcha_entries.deleted_at", null)
      .order("entry_date", { ascending: true, foreignTable: "roznamcha_entries" })
      .order("created_at", { ascending: true, foreignTable: "roznamcha_entries" })
      .order("id", { ascending: true })
      .limit(limit);

    const jlQuery = supabase
      .from("journal_lines")
      .select(
        "id, journal_entry_id, description, debit, credit, journal_entries!inner(entry_no, entry_date, status, posted_at, posted_by)"
      )
      .in("account_id", targetLedgerIds)
      .gte("journal_entries.entry_date", input.fromDate)
      .lte("journal_entries.entry_date", input.toDate)
      .limit(limit);

    let priorBatchQuery = supabase
      .from("ledger_posting_lines")
      .select("debit, credit, usd_amount, ledger_posting_batches!inner(entry_date, city_branch_id, country_branch_id)")
      .in("ledger_id", targetLedgerIds)
      .lt("ledger_posting_batches.entry_date", input.fromDate);

    let priorRozQuery = supabase
      .from("roznamcha_lines")
      .select("id, roznamcha_entry_id, debit, credit, currency, usd_rate, usd_amount, roznamcha_entries!inner(entry_date, deleted_at, city_branch_id, country_branch_id, country_id)")
      .in("ledger_id", targetLedgerIds)
      .lt("roznamcha_entries.entry_date", input.fromDate)
      .is("roznamcha_entries.deleted_at", null);

    // Investment account: the database rule below decides line by line, so entries posted by other branches or countries stay in it.
    const investmentLedger = !input.session.isSuperAdmin && Boolean((await withReadPg((sql: any) => sql`
      select public.investment_account_readable(${input.session.userId}::uuid, (select l.enterprise_account_id from public.ledgers l where l.id = ${header.ledgerId}::uuid)) as ok`) as any)?.[0]?.ok);
    // Owner rule 1-Jan-2027: an account of the login's OWN branch (or, for a country-level login, of its own country) is shown
    // whole — every entry on it, whoever posted it. On any other account only the entries the login's own branch / country
    // made are shown (the filters below).
    const granted = input.session.isSuperAdmin ? new Set<string>() : await grantedLedgerIds(input.session.userId, [header.ledgerId].filter(Boolean) as string[]);
    const ownAccount = (!outOfScope && accountOwnedBySession(input.session, header)) || granted.has(String(header.ledgerId));
    if (outOfScope && !ownAccount && !(input.session.cityBranchIds?.length || input.session.countryBranchIds?.length)) {
      // a country-level login on another country's account: posting batches carry no country, so none of them is shown
      const none = "00000000-0000-0000-0000-000000000000";
      batchQuery = batchQuery.eq("batch_id", none);
      priorBatchQuery = priorBatchQuery.eq("batch_id", none);
    }
    if (!input.session.isSuperAdmin && !investmentLedger && !ownAccount) {
      if (input.session.cityBranchIds && input.session.cityBranchIds.length > 0) {
        batchQuery = batchQuery.in("ledger_posting_batches.city_branch_id", input.session.cityBranchIds);
        priorBatchQuery = priorBatchQuery.in("ledger_posting_batches.city_branch_id", input.session.cityBranchIds);
        rozQuery = rozQuery.in("roznamcha_entries.city_branch_id", input.session.cityBranchIds);
        priorRozQuery = priorRozQuery.in("roznamcha_entries.city_branch_id", input.session.cityBranchIds);
      } else if (input.session.countryBranchIds && input.session.countryBranchIds.length > 0) {
        batchQuery = batchQuery.in("ledger_posting_batches.country_branch_id", input.session.countryBranchIds);
        priorBatchQuery = priorBatchQuery.in("ledger_posting_batches.country_branch_id", input.session.countryBranchIds);
        rozQuery = rozQuery.in("roznamcha_entries.country_branch_id", input.session.countryBranchIds);
        priorRozQuery = priorRozQuery.in("roznamcha_entries.country_branch_id", input.session.countryBranchIds);
      } else if (input.session.countryIds && input.session.countryIds.length > 0) {
        rozQuery = rozQuery.in("roznamcha_entries.country_id", input.session.countryIds);
        priorRozQuery = priorRozQuery.in("roznamcha_entries.country_id", input.session.countryIds);
      }
    }

    // Business-only login on a SHARED ("both") account: Shipping-tagged roznamcha activity is never part of its statement or its
    // opening balance (the mirror of the Shipping-only domain filter of the Shipping statement).
    // An account of one domain is shown with every entry on it: the other domain may post on it (owner rule 2-Jan-2027).
    const sharedAccount = sessionDomainFilter(input.session) === "business" && ((await withReadPg((sql: any) => sql`
      select ea.operational_domain from public.enterprise_accounts ea
      where ea.id = (select l.enterprise_account_id from public.ledgers l where l.id = ${header.ledgerId}::uuid)`)) as any)?.[0]?.operational_domain === "both";
    if (!investmentLedger && sharedAccount) {
      const notShipping = "operational_domain.is.null,operational_domain.neq.shipping";
      rozQuery = rozQuery.or(notShipping, { foreignTable: "roznamcha_entries" });
      priorRozQuery = priorRozQuery.or(notShipping, { foreignTable: "roznamcha_entries" });
    }

    const [batchRes, rozRes, jlRes, priorBatchRes, priorRozRes, reversedPairIds] = await Promise.all([
      batchQuery,
      rozQuery,
      jlQuery,
      priorBatchQuery,
      priorRozQuery,
      matchedReversalPairEntryIds(supabase)
    ]);
    // A cancelled entry and its reversal (matched pair, zero net per account) are left out of the rows AND the
    // opening balance together — the balance is unchanged; Activity Audit still lists both. See lib/roznamcha/reversal-pairs.
    const notReversedPair = (row: any) => !reversedPairIds.has(String(row?.roznamcha_entry_id ?? ""));

    if (batchRes.error) console.warn("batchRes query notice:", batchRes.error.message);
    if (rozRes.error) console.warn("rozRes query notice:", rozRes.error.message);

    const batchLines = (batchRes.data ?? []) as any[];
    const rozLines = await applyDailyRatesToLines((await filterInvestmentRows(input.session, "entry", (rozRes.data ?? []) as any[], (r: any) => r.roznamcha_entry_id)).filter(notReversedPair));
    const jlLines = (jlRes.data ?? []) as any[];

    // Enrichment uses explicit source IDs of already scoped Roznamcha rows. Never join by document
    // number, vary balances, or include an unrelated/cross-branch document on a statement.
    const detailsByEntry = new Map<string, LedgerBill>();
    if (input.includeBillDetails) {
      const entries = new Map(rozLines.map((row) => [row.roznamcha_entry_id as string, row.roznamcha_entries]));
      await Promise.all((Object.keys(LEDGER_BILL_TABLES) as (keyof typeof LEDGER_BILL_TABLES)[]).map(async (table) => {
        const related = [...entries].filter(([, entry]) => entry && ledgerBillSource(entry) === table && isUuid(entry.source_transaction_id));
        const ids = [...new Set<string>(related.map(([, entry]) => entry.source_transaction_id))];
        const documents = new Map<string, Record<string, unknown>>();
        for (let i = 0; i < ids.length; i += 100) {
          const response = await supabase.from(table).select(LEDGER_BILL_TABLES[table])
            .in("id", ids.slice(i, i + 100)).is("deleted_at", null);
          if (response.error) {
            console.warn("Ledger source details unavailable:", table, response.error.message);
            continue;
          }
          for (const doc of response.data ?? []) documents.set(doc.id, doc);
        }
        for (const [entryId, entry] of related) {
          const document = documents.get(entry.source_transaction_id);
          if (document && ledgerBillMatches(entry, document)) {
            detailsByEntry.set(entryId, restrictLedgerBillCurrency(projectLedgerBill(table, document),
              header.ledgerCurrency, input.session.isSuperAdmin));
          }
        }
      }));
    }

    // Build a map of roznamcha voucher_no to avoid double-counting journal_lines that MIRROR a
    // roznamcha entry. Purchase/Sales transfers post the same double-entry to BOTH roznamcha_lines
    // (voucher_no = VO-PURCHASE-<bill>) and journal_lines (entry_no = JV-PURCHASE-<bill>). The old
    // exact/prefix checks never matched JV-* against VO-*, so the mirrored journal line was counted
    // on top of the roznamcha line -> doubled debit/credit. Normalizing the voucher-type prefix
    // (VO-/JV-/…) so both reduce to the same core (PURCHASE-<bill>) fixes the duplicate posting.
    const stripVoucherTypePrefix = (value: string | null | undefined) =>
      String(value ?? "").trim().toUpperCase().replace(/^(VO|JV|VOU|VCH|JRN|GJ|CV|BV)-/, "");
    const rozVouchers = new Set(rozLines.map(r => r.roznamcha_entries?.voucher_no).filter(Boolean));
    const rozVoucherCores = new Set(
      [...rozVouchers].map((v) => stripVoucherTypePrefix(v as string)).filter(Boolean)
    );

    const extraJlLines = jlLines.filter(jl => {
      const entryNo = jl.journal_entries?.entry_no;
      if (!entryNo) return false;
      // Legacy exact/prefix variants
      if (rozVouchers.has(entryNo) || rozVouchers.has(`VO-${entryNo}`) || rozVouchers.has(`VO-PURCHASE-${entryNo}`)) return false;
      // Robust: JV-PURCHASE-<bill> mirrors VO-PURCHASE-<bill> once the voucher-type prefix is stripped
      if (rozVoucherCores.has(stripVoucherTypePrefix(entryNo))) return false;
      return true;
    });

    const merged = [
      ...batchLines.map((row) => ({
        entryDate: row.ledger_posting_batches?.entry_date as string,
        sourceTable: "ledger_posting_batches" as const,
        sourceId: row.batch_id as string,
        referenceNo: (row.ledger_posting_batches?.reference_no as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        createdById: (row.ledger_posting_batches?.created_by as string | null) ?? null,
        cityBranchId: (row.ledger_posting_batches?.city_branch_id as string | null) ?? null,
        countryBranchId: (row.ledger_posting_batches?.country_branch_id as string | null) ?? null,
        debit: toNumber(row.debit),
        credit: toNumber(row.credit),
        currency: (row.currency as string) ?? header.ledgerCurrency,
        usdRate: toNumber(row.usd_rate) || 1,
        usdAmount: toNumber(row.usd_amount),
        createdAt: row.created_at as string,
        countryId: null,
        entrySerialNo: null,
        superAdminSerialNo: null,
        countrySerialNo: null,
        branchSerialNo: null
      })),
      ...rozLines.map((row) => ({
        entryDate: row.roznamcha_entries?.entry_date as string,
        sourceTable: "roznamcha_entries" as const,
        sourceId: row.roznamcha_entry_id as string,
        referenceNo: (row.roznamcha_entries?.voucher_no as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        createdById: (row.roznamcha_entries?.created_by as string | null) ?? null,
        cityBranchId: (row.roznamcha_entries?.city_branch_id as string | null) ?? null,
        countryBranchId: (row.roznamcha_entries?.country_branch_id as string | null) ?? null,
        debit: toNumber(row.debit),
        credit: toNumber(row.credit),
        currency: (row.currency as string) ?? header.ledgerCurrency,
        usdRate: toNumber(row.usd_rate) || 1,
        usdAmount: toNumber(row.usd_amount),
        createdAt: (row.roznamcha_entries?.created_at as string | null) ?? (row.roznamcha_entries?.entry_date as string),
        countryId: row.roznamcha_entries?.country_id ?? null,
        entrySerialNo: row.entry_serial_number ?? row.roznamcha_entries?.entry_serial_number ?? null,
        entry: input.includeBillDetails && row.roznamcha_entries ? {
          sourceModule: row.roznamcha_entries.source_module, sourceType: row.roznamcha_entries.source_transaction_type,
          entryCategory: row.roznamcha_entries.entry_category, journalNo: row.roznamcha_entries.journal_no,
          referenceNo: row.roznamcha_entries.source_reference_no || row.roznamcha_entries.reference_no, narration: row.roznamcha_entries.narration,
        } : null,
        sourceModule: (row.roznamcha_entries?.source_module as string | null) ?? null,
        sourceType: (row.roznamcha_entries?.source_transaction_type as string | null) ?? null,
        sourceRef: (row.roznamcha_entries?.source_reference_no as string | null) ?? null,
        superAdminSerialNo: (row.roznamcha_entries?.super_admin_serial_number as string | null) ?? null,
        countrySerialNo: (row.roznamcha_entries?.country_transaction_serial_number as string | null) ?? null,
        branchSerialNo: row.roznamcha_entries?.city_branch_transaction_serial ?? row.roznamcha_entries?.main_branch_transaction_serial ?? row.roznamcha_entries?.branch_transaction_serial_number ?? null
      })),
      ...extraJlLines.map((row) => ({
        entryDate: row.journal_entries?.entry_date as string,
        sourceTable: "roznamcha_entries" as const,
        sourceId: row.journal_entry_id as string,
        referenceNo: (row.journal_entries?.entry_no as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        createdById: (row.journal_entries?.posted_by as string | null) ?? null,
        cityBranchId: null,
        countryBranchId: null,
        debit: toNumber(row.debit),
        credit: toNumber(row.credit),
        currency: header.ledgerCurrency,
        usdRate: 1,
        usdAmount: toNumber(row.debit > 0 ? row.debit : row.credit),
        createdAt: (row.journal_entries?.posted_at as string | null) ?? (row.journal_entries?.entry_date as string),
        countryId: null,
        entrySerialNo: null,
        superAdminSerialNo: null,
        countrySerialNo: null,
        branchSerialNo: null
      }))
    ]
      .filter((row) => Boolean(row.entryDate))
      .sort((a, b) => {
        if (a.entryDate !== b.entryDate) return a.entryDate < b.entryDate ? -1 : 1;
        if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
        return a.sourceId < b.sourceId ? -1 : 1;
      });

    const createdByIds = unique(merged.map((row) => row.createdById));
    const cityBranchIds = unique(merged.map((row) => row.cityBranchId));
    const countryBranchIds = unique(merged.map((row) => row.countryBranchId));

    const [usersRes, countryBranchesRes, cityBranchesRes] = await Promise.all([
      createdByIds.length
        ? supabase.from("profiles").select(input.includeBillDetails ? "id, full_name, user_code" : "id, full_name").in("id", createdByIds).is("deleted_at", null)
        : Promise.resolve({ data: [], error: null }),
      countryBranchIds.length
        ? supabase.from("country_branches").select("id, name, code").in("id", countryBranchIds).is("deleted_at", null)
        : Promise.resolve({ data: [], error: null }),
      cityBranchIds.length
        ? supabase.from("city_branches").select("id, name, code").in("id", cityBranchIds).is("deleted_at", null)
        : Promise.resolve({ data: [], error: null })
    ]);

    if (usersRes.error) throw new Error(usersRes.error.message);
    if (countryBranchesRes.error) throw new Error(countryBranchesRes.error.message);
    if (cityBranchesRes.error) throw new Error(cityBranchesRes.error.message);

    const userById = new Map(((usersRes.data ?? []) as Array<{ id: string; full_name: string | null; user_code?: string | null }>).map((u) => [u.id, u]));

    const branchNameById = new Map<string, string>();
    const branchCodeById = new Map<string, string>();
    for (const b of (countryBranchesRes.data ?? [])) {
      branchNameById.set(b.id, b.name);
      if (b.code) branchCodeById.set(b.id, b.code);
    }
    for (const b of (cityBranchesRes.data ?? [])) {
      branchNameById.set(b.id, b.name);
      if (b.code) branchCodeById.set(b.id, b.code);
    }

    // Earlier days an ordinary Investment reader may not open are not disclosed through the opening balance either.
    priorRozRes.data = await filterInvestmentRows(input.session, "entry", priorRozRes.data as any[], (r: any) => r.roznamcha_entry_id);

    let priorDebit = 0;
    let priorCredit = 0;
    for (const r of ((priorBatchRes.data ?? []) as any[])) {
      priorDebit += toNumber(r.debit);
      priorCredit += toNumber(r.credit);
    }
    for (const r of ((priorRozRes.data ?? []) as any[]).filter(notReversedPair)) {
      priorDebit += toNumber(r.debit);
      priorCredit += toNumber(r.credit);
    }

    const creditNormal = header.normalBalance === "credit";
    const openingBalance = creditNormal ? (priorCredit - priorDebit) : (priorDebit - priorCredit);
    // the same balance in USD, each earlier line at the approved rate of its own date
    let openingBalanceUsd = 0;
    const priorRoz = await applyDailyRatesToLines(((priorRozRes.data ?? []) as any[]).filter(notReversedPair));
    for (const r of [...((priorBatchRes.data ?? []) as any[]), ...priorRoz]) {
      const sign = toNumber(r.debit) > 0 ? 1 : -1;
      openingBalanceUsd += (creditNormal ? -sign : sign) * toNumber(r.usd_amount);
    }
    let running = openingBalance;

    const lines: LedgerStatementLine[] = merged.map((row) => {
      running += creditNormal ? row.credit - row.debit : row.debit - row.credit;
      const branchId = row.cityBranchId || row.countryBranchId;
      const branchName = branchId ? branchNameById.get(branchId) ?? null : null;
      const serialVisibility = ledgerSerialVisibility(input.session, row.countryId);

      return {
        entryDate: row.entryDate,
        sourceTable: row.sourceTable,
        sourceId: row.sourceId,
        referenceNo: row.referenceNo,
        description: row.description,
        createdById: row.createdById,
        createdByName: row.createdById ? (userById.get(row.createdById)?.full_name ?? null) : null,
        debit: row.debit,
        credit: row.credit,
        currency: row.currency,
        usdRate: row.usdRate || 1,
        usdAmount: row.usdAmount,
        createdAt: row.createdAt,
        runningBalance: running,
        category: ledgerEntryCategory((row as any).sourceModule, (row as any).sourceType, row.sourceTable),
        billNo: ledgerBillNo((row as any).sourceRef),
        superAdminSerialNo: serialVisibility.global ? row.superAdminSerialNo : null,
        countrySerialNo: serialVisibility.country ? row.countrySerialNo : null,
        branchSerialNo: row.branchSerialNo,
        branchName,
        ...(input.includeBillDetails ? {
          bill: detailsByEntry.get(row.sourceId) ?? null,
          posting: (row as any).entry ? postingView({ ...(row as any).entry, bill: detailsByEntry.get(row.sourceId) ?? null }) : null,
          entrySerialNo: row.entrySerialNo,
          branchCode: branchId ? branchCodeById.get(branchId) ?? null : null,
          createdByCode: row.createdById ? userById.get(row.createdById)?.user_code ?? null : null,
        } : {})
      };
    });

    // true when only the login's own entries are shown (another branch's / country's account) — the screen says so
    const onlyOwnEntries = !input.session.isSuperAdmin && !investmentLedger && !ownAccount;
    return { header, lines, openingBalance, openingBalanceUsd, onlyOwnEntries };
  }
}

export const ledgerReportService = new LedgerReportService();
