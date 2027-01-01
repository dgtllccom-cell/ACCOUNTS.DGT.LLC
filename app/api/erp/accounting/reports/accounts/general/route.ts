import { sqlInvestmentAccountVisible, filterInvestmentRows } from "@/lib/investment/access";
import { isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";
import { ownBranchOnly } from "@/lib/accounts/register-scope";
import { attachAccountClass } from "@/lib/accounts/account-class";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession, sessionInDomain } from "@/lib/auth/session";
import { DOMAIN_SUPER_ADMIN_ROLES } from "@/lib/permissions/enterprise-roles";
import { ledgerScopeSchema, supportedLanguageSchema, uuidSchema } from "@/lib/api/erp-validation";
import { withLocalPg } from "@/lib/db/local-postgres";
import { matchedReversalPairEntryIds } from "@/lib/roznamcha/reversal-pairs";
import { localizeRecordNames, getPhraseTranslator, translationMatchSet } from "@/lib/i18n/localize-records";
import { getAppEnvironment } from "@/lib/env/environment";
import { getRequestLanguage } from "@/lib/i18n/server";
import { translateCountry } from "@/lib/i18n/table-values";

type SerialLevelKey = "account" | "branch" | "country" | "super_admin";
type SerialLevel = { level: 1 | 2 | 3 | 4; key: SerialLevelKey; value: string };

/**
 * Account-number levels each role may see. Levels are numbered outward from the account:
 * 1 = account number, 2 = branch, 3 = country, 4 = super admin.
 * Exact role names only: a country_user or any other general user must not match a country admin.
 * Operations-profile roles are the same level as their admin counterpart (see deriveEffectiveRole).
 */
const SERIAL_LEVELS_BY_ROLE: Readonly<Record<string, readonly number[]>> = {
  super_admin: [1, 2, 3, 4],
  business_super_admin: [1, 2, 3, 4],
  shipping_super_admin: [1, 2, 3, 4],
  country_admin: [2, 3],
  country_operations_admin: [2, 3],
  main_branch_admin: [2],
  city_branch_admin: [2],
  city_operations_admin: [2],
};

/**
 * Which account-number levels a viewer may see: the union over their roles
 * (branch admins see 2; country admins see 2 and 3; super admins see all four).
 * A viewer with no admin role is a general user and sees only level 1.
 * Decided on the server so levels a viewer may not see are never sent to the browser.
 */
function visibleSerialLevelsFor(session: { isSuperAdmin?: boolean; roles?: string[] }): Set<number> {
  if (session.isSuperAdmin) return new Set([1, 2, 3, 4]);
  const visible = new Set<number>();
  for (const role of session.roles ?? []) {
    for (const level of SERIAL_LEVELS_BY_ROLE[role] ?? []) visible.add(level);
  }
  if (visible.size === 0) visible.add(1);
  return visible;
}

function buildSerialLevels(
  account: {
    account_number?: string | null;
    code?: string | null;
    branch_serial?: string | null;
    country_serial?: string | null;
    super_admin_serial?: string | null;
    branch_serial_number?: string | null;
    country_serial_number?: string | null;
    account_serial_number?: number | string | null;
    branch_code?: string | null;
  },
  visible: Set<number>
): SerialLevel[] {
  const acctNum = account.account_number || account.code || "-";
  const brSerial = account.branch_serial || account.branch_serial_number || (account.branch_code ? `${account.branch_code}-${acctNum}` : "-");
  const ctSerial = account.country_serial || account.country_serial_number || "-";
  const saSerial = account.super_admin_serial || (acctNum !== "-" ? `GBL-${acctNum}` : "-");

  const all: SerialLevel[] = [
    { level: 1, key: "account", value: acctNum },
    { level: 2, key: "branch", value: brSerial },
    { level: 3, key: "country", value: ctSerial },
    { level: 4, key: "super_admin", value: saSerial },
  ];
  return all.filter((item) => visible.has(item.level));
}

/**
 * Localize the free-form account NAME of a set of report rows through the single ERP
 * 3-tier resolver (record-specific approved translation → central system_dictionary →
 * honest original). Mutates `accountName` in place. Safe no-op when DATABASE_URL is
 * unset or nothing resolves (keeps the original text).
 */
async function localizeAccountNames<T extends { accountId: string; accountName: string }>(
  rows: T[],
  language: "en" | "ar" | "ur" | "fa" | "ps"
): Promise<T[]> {
  if (!rows.length) return rows;
  const localized = await localizeRecordNames(
    rows.map((row) => ({ id: row.accountId, name: row.accountName })),
    "enterprise_accounts",
    "name",
    language,
    { phraseFallback: true }
  );
  const nameById = new Map(localized.map((row) => [row.id, row.name] as const));
  for (const row of rows) {
    const resolved = nameById.get(row.accountId);
    if (resolved) row.accountName = resolved;
  }
  return rows;
}

const querySchema = z.object({
  q: z.string().trim().max(200).optional(),
  scope: ledgerScopeSchema.optional(),
  countryId: uuidSchema.optional(),
  countryBranchId: uuidSchema.optional(),
  cityBranchId: uuidSchema.optional(),
  status: z.enum(["all", "active", "archived"]).default("all"),
  fromDate: z.string().date().optional(),
  toDate: z.string().date().optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(1000),
  language: supportedLanguageSchema.default("en")
});

const ALLOWED_COUNTRY_ACCOUNT_CODES = [
  "PAK-CORP-GEN-001", "CT-INTER-PK",
  "UAE-CORP-GEN-001", "CT-INTER-AE",
  "AFG-CORP-GEN-001", "CT-INTER-AF",
  "IND-CORP-GEN-001", "0005-IND-HUB", "CT-INTER-IN"
];

type EnterpriseAccountRow = {
  id: string;
  scope: "super_admin" | "country" | "main_branch" | "city_branch";
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
  parent_id: string | null;
  customer_id: string | null;
  company_id: string | null;
  bank_id: string | null;
  code: string;
  account_number: string | null;
  customer_number: string | null;
  account_serial_number: string | number | null;
  country_serial_number: string | null;
  branch_serial_number: string | null;
  manual_reference_number: string | null;
  creation_date: string | null;
  branch_code: string | null;
  branch_account_sequence: string | number | null;
  name: string;
  kind: "asset" | "liability" | "equity" | "income" | "expense";
  currency: string;
  opening_balance: string | number;
  current_balance: string | number;
  status: "active" | "archived";
  is_control_account: boolean;
  contacts?: Array<{ type: string; value: string }>;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
};

type LedgerRow = {
  id: string;
  enterprise_account_id: string | null;
  parent_ledger_id: string | null;
  code: string;
  name: string;
  currency: string;
  opening_balance: string | number;
  current_balance: string | number;
  debit_total: string | number | null;
  credit_total: string | number | null;
  normal_balance: "debit" | "credit" | null;
  is_active: boolean | null;
  created_at: string;
  updated_at: string;
};

type PostingLineRow = {
  enterprise_account_id: string | null;
  ledger_id: string | null;
  batch_id: string;
  debit: string | number;
  credit: string | number;
  currency: string;
  usd_rate: string | number;
  usd_amount: string | number;
  created_at: string;
};

type PostingBatchRow = {
  id: string;
  reference_no: string | null;
  entry_date: string;
  status: string | null;
  created_at: string;
};

type RoznamchaLineRow = {
  enterprise_account_id: string | null;
  ledger_id: string | null;
  roznamcha_entry_id: string;
  debit: string | number;
  credit: string | number;
  currency: string;
  usd_rate: string | number;
  usd_amount: string | number;
};

type RoznamchaEntryRow = {
  id: string;
  voucher_no: string | null;
  entry_date: string;
  status: string | null;
  created_at: string;
};

type AuditRow = {
  entity_id: string | null;
  entity_table: string;
  action: string;
  created_at: string;
};

function toNumber(value: string | number | null | undefined) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function titleCase(input: string) {
  return input
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function scopeLabel(scope: EnterpriseAccountRow["scope"]) {
  if (scope === "super_admin") return "Super Admin";
  if (scope === "country") return "Country";
  if (scope === "main_branch") return "Main Branch";
  return "City Branch";
}

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseIdPrefix(id: string | null | undefined) {
  if (!id) return "-";
  return id.slice(0, 8).toUpperCase();
}

function latestByDate<T extends { created_at: string }>(rows: T[]) {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function isMissingPrivilegedSupabaseKey(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.includes("SUPABASE_SECRET_KEY") || message.includes("SUPABASE_SERVICE_ROLE_KEY");
}

// The country-level clearing ledgers the ERP expects to exist. Reference geography, trade
// counterparties, their banks and the super-admin capital account are NOT seeded here —
// those are created through the scoped Account Setup / Master UIs and the migration set.
// Each entry is `scope='country'` (so `country_id` is required and branch ids stay null,
// per enterprise_accounts_scope_chk) and is inserted only when its country already exists.
const CORE_CLEARING_LEDGERS: Array<{
  iso2: string; nameNeedle: string; code: string; account_number: string; customer_number: string;
  account_serial_number: number; country_serial_number: number; branch_serial_number: number;
  branch_code: string; branch_account_sequence: number; manual_ref: string; name: string;
  currency: string; kind: string;
}> = [
  { iso2: "AE", nameNeedle: "emirates", code: "UAE-CORP-GEN-001", account_number: "1000001", customer_number: "CUST-UAE-0001", account_serial_number: 1000001, country_serial_number: 1000001, branch_serial_number: 1, branch_code: "BR-DXB-001", branch_account_sequence: 1, manual_ref: "0001-UAE-HUB", name: "United Arab Emirates Main Country Clearing Ledger", currency: "AED", kind: "asset" },
  { iso2: "PK", nameNeedle: "pakistan", code: "PAK-CORP-GEN-001", account_number: "2000001", customer_number: "CUST-PAK-0001", account_serial_number: 2000001, country_serial_number: 2000001, branch_serial_number: 1, branch_code: "BR-KHI-001", branch_account_sequence: 1, manual_ref: "0002-PAK-HUB", name: "Pakistan National Central Clearing Ledger", currency: "PKR", kind: "asset" },
  { iso2: "AF", nameNeedle: "afghanistan", code: "AFG-CORP-GEN-001", account_number: "3000001", customer_number: "CUST-AFG-0001", account_serial_number: 3000001, country_serial_number: 3000001, branch_serial_number: 1, branch_code: "BR-KBL-001", branch_account_sequence: 1, manual_ref: "0003-AFG-HUB", name: "Afghanistan National Central Clearing Ledger", currency: "AFN", kind: "asset" },
  { iso2: "CN", nameNeedle: "china", code: "CHN-CORP-GEN-001", account_number: "4000001", customer_number: "CUST-CHN-0001", account_serial_number: 4000001, country_serial_number: 4000001, branch_serial_number: 1, branch_code: "BR-BJS-001", branch_account_sequence: 1, manual_ref: "0004-CHN-HUB", name: "China & International Trade Clearing Ledger", currency: "USD", kind: "asset" },
  { iso2: "IN", nameNeedle: "india", code: "IND-CORP-GEN-001", account_number: "5000001", customer_number: "CUST-IND-0001", account_serial_number: 5000001, country_serial_number: 5000001, branch_serial_number: 1, branch_code: "BR-DEL-001", branch_account_sequence: 1, manual_ref: "0005-IND-HUB", name: "India National Central Clearing Ledger", currency: "INR", kind: "asset" },
];

async function ensureCoreMasterAccounts(sql: any) {
  // Structural master data is provisioned deliberately through the scoped Account Setup /
  // Master UIs and the migration set — never auto-seeded from a report GET on a live
  // database. This convenience bootstrap runs in development only, and only ensures the
  // country clearing ledgers above; it never creates countries, geography, companies or banks.
  if (getAppEnvironment() === "production") return;
  try {
    // `public.countries` keys its ISO alpha-2 code in the `iso2` column (there is no `code`).
    const countries = await sql`SELECT id, name, iso2 FROM public.countries;`;
    const findCountry = (iso2: string, needle: string) =>
      countries.find((c: any) =>
        String(c?.iso2 ?? "").toUpperCase() === iso2 ||
        String(c?.name ?? "").toLowerCase().includes(needle)
      );

    for (const acc of CORE_CLEARING_LEDGERS) {
      const country = findCountry(acc.iso2, acc.nameNeedle);
      if (!country?.id) continue; // country not set up yet — skip, don't fabricate one

      const [existing] = await sql`
        SELECT id FROM public.enterprise_accounts
        WHERE code = ${acc.code} OR manual_reference_number = ${acc.manual_ref}
        LIMIT 1;
      `;
      if (existing) continue;

      const [inserted] = await sql`
        INSERT INTO public.enterprise_accounts (
          code, name, account_number, customer_number,
          account_serial_number, country_serial_number, branch_serial_number,
          branch_code, branch_account_sequence, creation_date,
          manual_reference_number, currency, country_id,
          scope, kind, status, is_control_account, opening_balance, current_balance
        ) VALUES (
          ${acc.code}, ${acc.name}, ${acc.account_number}, ${acc.customer_number},
          ${acc.account_serial_number}, ${acc.country_serial_number}, ${acc.branch_serial_number},
          ${acc.branch_code}, ${acc.branch_account_sequence}, NOW(),
          ${acc.manual_ref}, ${acc.currency}, ${country.id},
          'country', ${acc.kind}, 'active', true, 0, 0
        ) RETURNING id;
      `;
      if (inserted?.id) {
        await sql`
          INSERT INTO public.ledgers (
            enterprise_account_id, code, name, currency, scope, country_id, is_active
          ) VALUES (
            ${inserted.id}, ${acc.code}, ${acc.name}, ${acc.currency}, 'country', ${country.id}, true
          ) ON CONFLICT DO NOTHING;
        `;
      }
    }
  } catch (e) {
    console.error("Auto-ensuring core clearing ledgers (dev only) skipped:", e instanceof Error ? e.message : e);
  }
}

async function buildAccountsReportViaLocalPg(session: Awaited<ReturnType<typeof requireErpSession>>, effectiveQuery: z.infer<typeof querySchema>) {
  const viaPg = await withLocalPg(async (sql) => {
    await ensureCoreMasterAccounts(sql);
    const limit = Math.max(1, Math.min(effectiveQuery.limit ?? 1000, 2000));
    const scopeWhere = effectiveQuery.scope ? sql`and ea.scope = ${effectiveQuery.scope}` : sql``;

    // RBAC & Scope enforcement
    const isSuperAdmin = session.isSuperAdmin;
    const isDomainSuperAdmin = Boolean(
      session.roles?.some((r) => (DOMAIN_SUPER_ADMIN_ROLES as readonly string[]).includes(r))
    );
    const sessionCountryIds = session.countryIds?.length ? session.countryIds : null;
    const sessionCountryBranchIds = session.countryBranchIds?.length ? session.countryBranchIds : null;
    const sessionCityBranchIds = session.cityBranchIds?.length ? session.cityBranchIds : null;

    const rbacSuperAdminGuard = !isSuperAdmin ? sql`and ea.scope != 'super_admin'` : sql``;
    const rbacCountryGuard = (!isSuperAdmin && sessionCountryIds) ? sql`and ea.country_id = any(${sessionCountryIds}::uuid[])` : sql``;
    const rbacBranchGuard = (!isSuperAdmin && (sessionCityBranchIds || sessionCountryBranchIds))
      ? sql`and (
          ea.city_branch_id = any(${sessionCityBranchIds ?? []}::uuid[])
          or (ea.city_branch_id is null and ea.country_branch_id = any(${sessionCountryBranchIds ?? []}::uuid[]))
          or (ea.city_branch_id is null and ea.country_branch_id is null and ea.country_id = any(${sessionCountryIds ?? []}::uuid[]))
        )`
      : sql``;

    // Operational domain guard
    const shippingOnly = isShippingDomainOnly(session);
    const domainGuard = shippingOnly
      ? sql`and ea.operational_domain in ('shipping', 'both')`
      : (!sessionInDomain(session, "shipping"))
      ? sql`and (ea.operational_domain is null or ea.operational_domain in ('business', 'both'))`
      : sql``;

    const countryWhere = effectiveQuery.countryId ? sql`and ea.country_id = ${effectiveQuery.countryId}` : sql``;
    const countryBranchWhere = effectiveQuery.countryBranchId ? sql`and ea.country_branch_id = ${effectiveQuery.countryBranchId}` : sql``;
    const cityBranchWhere = effectiveQuery.cityBranchId ? sql`and ea.city_branch_id = ${effectiveQuery.cityBranchId}` : sql``;
    const statusWhere = effectiveQuery.status !== "all" ? sql`and ea.status = ${effectiveQuery.status}` : sql``;
    const fromWhere = effectiveQuery.fromDate ? sql`and ea.created_at >= ${`${effectiveQuery.fromDate}T00:00:00.000Z`}` : sql``;
    const toWhere = effectiveQuery.toDate ? sql`and ea.created_at <= ${`${effectiveQuery.toDate}T23:59:59.999Z`}` : sql``;

    const rows = await sql`
      select
        ea.id,
        ea.scope,
        ea.country_id,
        ea.country_branch_id,
        ea.city_branch_id,
        ea.parent_id,
        ea.customer_id,
        ea.company_id,
        ea.bank_id,
        ea.code,
        ea.account_number,
        ea.customer_number,
        ea.account_serial_number,
        ea.country_serial_number,
        ea.branch_serial_number,
        ea.manual_reference_number,
        ea.creation_date,
        ea.branch_code,
        ea.branch_account_sequence,
        ea.name,
        ea.kind,
        ea.currency,
        ea.opening_balance,
        ea.current_balance,
        ea.status,
        ea.is_control_account,
        ea.contacts,
        ea.created_by,
        creator.full_name as creator_name,
        creator.user_code as creator_user_code,
        ea.created_at,
        ea.updated_at,
        c.name as country_name,
        c.iso2 as country_code,
        cb.name as country_branch_name,
        cb.code as country_branch_code,
        cib.city_name as city_name,
        cib.code as city_code,
        led.id as ledger_id,
        led.code as ledger_code,
        led.name as ledger_name,
        led.currency as ledger_currency,
        led.is_active as ledger_is_active,
        co.name as company_name,
        co.legal_name as company_legal_name,
        co.owner_name as company_owner_name,
        cust.customer_name as customer_name,
        bank.bank_name as bank_name,
        bank.branch_name as bank_branch_name,
        bank.account_number as bank_account_number,
        bank.phone as bank_phone,
        bank.email as bank_email,
        ea.category as ea_category,
        ea.category_id as ea_category_id,
        ac.name as category_name,
        ac.code as category_code,
        ac.account_type as category_account_type
      from public.enterprise_accounts ea
      left join public.profiles creator on creator.id = ea.created_by
      left join public.countries c on c.id = ea.country_id
      left join public.country_branches cb on cb.id = ea.country_branch_id
      left join public.city_branches cib on cib.id = ea.city_branch_id
      left join public.account_categories ac on ac.id = ea.category_id or (ea.category_id is null and upper(ac.code) = upper(ea.category))
      left join lateral (
        select l.id, l.code, l.name, l.currency, l.is_active
        from public.ledgers l
        where l.enterprise_account_id = ea.id and l.deleted_at is null
        order by l.created_at desc
        limit 1
      ) led on true
      left join public.companies co on co.id = ea.company_id and co.deleted_at is null
      left join public.customers cust on cust.id = ea.customer_id and cust.deleted_at is null
      left join public.banks bank on bank.id = ea.bank_id and bank.deleted_at is null
      where ea.deleted_at is null
        ${rbacSuperAdminGuard}
        ${rbacCountryGuard}
        ${rbacBranchGuard}
        ${domainGuard}
        and ${sqlInvestmentAccountVisible(sql, session, "ea.id")}
        and (
          (
            true
            ${scopeWhere}
            ${countryWhere}
            ${countryBranchWhere}
            ${cityBranchWhere}
          )
          or (
            ea.code in ('PAK-CORP-GEN-001', 'AFG-CORP-GEN-001', 'IND-CORP-GEN-001', '0005-IND-HUB', 'UAE-CORP-GEN-001', 'CT-INTER-PK', 'CT-INTER-AF', 'CT-INTER-IN', 'CT-INTER-AE')
            -- a report shows balances: another country's clearing ledger is Super Admin only
            and (${session.isSuperAdmin} or ${isDomainSuperAdmin} or (ea.country_id = any(${session.countryIds ?? []}::uuid[]) and ${!sessionCityBranchIds && !sessionCountryBranchIds}))
          )
        )
        ${statusWhere}
        ${fromWhere}
        ${toWhere}
      order by ea.created_at desc
      limit ${limit}
    `;

    // Query standalone country ledgers from public.ledgers if any exist (e.g. CT-INTER-* or *-CORP-GEN-*)
    const standaloneCountryLedgers = await sql`
      select
        l.id,
        'country' as scope,
        l.country_id,
        null::uuid as country_branch_id,
        null::uuid as city_branch_id,
        null::uuid as parent_id,
        null::uuid as customer_id,
        null::uuid as company_id,
        null::uuid as bank_id,
        l.code,
        l.code as account_number,
        ('CUST-' || l.code) as customer_number,
        0 as account_serial_number,
        '-' as country_serial_number,
        '-' as branch_serial_number,
        l.code as manual_reference_number,
        l.created_at as creation_date,
        null as branch_code,
        0 as branch_account_sequence,
        l.name,
        'asset' as kind,
        l.currency,
        0 as opening_balance,
        0 as current_balance,
        case when l.is_active then 'active' else 'inactive' end as status,
        true as is_control_account,
        '[]'::jsonb as contacts,
        null::uuid as created_by,
        'Super Admin' as creator_name,
        'SA' as creator_user_code,
        l.created_at,
        l.updated_at,
        c.name as country_name,
        c.iso2 as country_code,
        null as country_branch_name,
        null as country_branch_code,
        null as city_name,
        null as city_code,
        l.id as ledger_id,
        l.code as ledger_code,
        l.name as ledger_name,
        l.currency as ledger_currency,
        l.is_active as ledger_is_active,
        null as company_name,
        null as company_legal_name,
        null as company_owner_name,
        null as customer_name,
        null as bank_name,
        null as bank_branch_name,
        null as bank_account_number,
        null as bank_phone,
        null as bank_email
      from public.ledgers l
      left join public.countries c on c.id = l.country_id
      where l.deleted_at is null
        and l.is_active = true
        and l.code in ('PAK-CORP-GEN-001', 'AFG-CORP-GEN-001', 'IND-CORP-GEN-001', '0005-IND-HUB', 'UAE-CORP-GEN-001', 'CT-INTER-PK', 'CT-INTER-AF', 'CT-INTER-IN', 'CT-INTER-AE')
        and (${session.isSuperAdmin} or ${isDomainSuperAdmin} or (l.country_id = any(${session.countryIds ?? []}::uuid[]) and ${!sessionCityBranchIds && !sessionCountryBranchIds}))
      order by l.created_at asc
      limit 20
    `;

    const existingCodes = new Set((rows as Array<any>).map((r) => r.code));
    const mergedRows = [...(rows as Array<any>)];
    for (const sled of standaloneCountryLedgers as Array<any>) {
      if (!existingCodes.has(sled.code)) {
        mergedRows.push(sled);
        existingCodes.add(sled.code);
      }
    }

    const accountIds = mergedRows.map((r) => r.id);
    const ledgerIds = mergedRows.map((r) => r.ledger_id).filter(Boolean);

    // NOTE: the local-pg pooler connection (max:1) does not pipeline — run sequentially,
    // never Promise.all. Ledger movements come from `ledger_posting_lines` (there is no
    // `posting_lines` table).
    const rozLines = accountIds.length > 0
      ? await sql`
            select rl.enterprise_account_id, rl.ledger_id, rl.debit, rl.credit, rl.currency, rl.usd_rate, rl.usd_amount,
                   re.voucher_no as reference_no, re.entry_date, re.created_at
            from public.roznamcha_lines rl
            join public.roznamcha_entries re on re.id = rl.roznamcha_entry_id and re.deleted_at is null
            where (rl.enterprise_account_id = any(${accountIds}) or (rl.ledger_id is not null and rl.ledger_id = any(${ledgerIds})))
            order by re.entry_date desc, re.created_at desc
            limit 1000;
          `
      : [];
    const postingLines = ledgerIds.length > 0
      ? await sql`
            select pl.enterprise_account_id, pl.ledger_id, pl.debit, pl.credit, pl.currency, pl.usd_rate, pl.usd_amount,
                   pb.reference_no, pb.entry_date, pb.created_at
            from public.ledger_posting_lines pl
            join public.ledger_posting_batches pb on pb.id = pl.batch_id and pb.deleted_at is null
            where (pl.enterprise_account_id = any(${accountIds}) or pl.ledger_id = any(${ledgerIds}))
            order by pb.entry_date desc, pb.created_at desc
            limit 1000;
          `
      : [];

    const movementsByAccount = new Map<string, Array<any>>();
    const movementsByLedger = new Map<string, Array<any>>();

    for (const line of rozLines) {
      const item = {
        source: "roznamcha" as const,
        referenceNo: line.reference_no,
        entryDate: line.entry_date ? String(line.entry_date).slice(0, 10) : line.created_at,
        debit: toNumber(line.debit),
        credit: toNumber(line.credit),
        currency: line.currency || "USD",
        usdRate: toNumber(line.usd_rate) || 1,
        usdAmount: toNumber(line.usd_amount) || (
          toNumber(line.usd_rate) >= 1
            ? Math.round(((toNumber(line.debit) + toNumber(line.credit)) / toNumber(line.usd_rate)) * 10000) / 10000
            : (toNumber(line.debit) + toNumber(line.credit))
        )
      };
      if (line.enterprise_account_id) {
        if (!movementsByAccount.has(line.enterprise_account_id)) movementsByAccount.set(line.enterprise_account_id, []);
        movementsByAccount.get(line.enterprise_account_id)!.push(item);
      }
      if (line.ledger_id) {
        if (!movementsByLedger.has(line.ledger_id)) movementsByLedger.set(line.ledger_id, []);
        movementsByLedger.get(line.ledger_id)!.push(item);
      }
    }

    for (const line of postingLines) {
      const item = {
        source: "ledger" as const,
        referenceNo: line.reference_no,
        entryDate: line.entry_date ? String(line.entry_date).slice(0, 10) : line.created_at,
        debit: toNumber(line.debit),
        credit: toNumber(line.credit),
        currency: line.currency || "USD",
        usdRate: toNumber(line.usd_rate) || 1,
        usdAmount: toNumber(line.usd_amount) || (
          toNumber(line.usd_rate) >= 1
            ? Math.round(((toNumber(line.debit) + toNumber(line.credit)) / toNumber(line.usd_rate)) * 10000) / 10000
            : (toNumber(line.debit) + toNumber(line.credit))
        )
      };
      if (line.enterprise_account_id) {
        if (!movementsByAccount.has(line.enterprise_account_id)) movementsByAccount.set(line.enterprise_account_id, []);
        movementsByAccount.get(line.enterprise_account_id)!.push(item);
      }
      if (line.ledger_id) {
        if (!movementsByLedger.has(line.ledger_id)) movementsByLedger.set(line.ledger_id, []);
        movementsByLedger.get(line.ledger_id)!.push(item);
      }
    }

    const filtered = (mergedRows as Array<any>).map((account) => {
      const contactsList = Array.isArray(account.contacts) ? account.contacts : [];
      const companyName = account.company_legal_name || account.company_name || "-";
      const branchType = scopeLabel(account.scope);
      const branchName =
        account.scope === "city_branch"
          ? (account.city_name ? `${account.city_name} Branch` : "City Branch")
          : account.scope === "main_branch"
            ? (account.country_branch_name || (account.country_name ? `${account.country_name} Main Branch` : "Main Branch"))
            : account.scope === "country"
              ? (account.country_name ? `${account.country_name} Main Branch` : "Country Level")
              : "Super Admin";

      const branchCode =
        account.scope === "city_branch"
          ? (account.city_code || (account.branch_code && account.branch_code !== "BRANCH" ? account.branch_code : null) || account.country_branch_code || account.country_code || "-")
          : account.scope === "main_branch"
            ? (account.country_branch_code || (account.branch_code && account.branch_code !== "BRANCH" ? account.branch_code : null) || (account.country_code ? `${account.country_code}-MAIN` : "MAIN"))
            : (account.country_code || "-");

      const creatorName = account.creator_name || "Super Admin";
      const creatorCode = account.creator_user_code || "-";

      const rawMovements = [
        ...(movementsByAccount.get(account.id) || []),
        ...(account.ledger_id ? movementsByLedger.get(account.ledger_id) || [] : [])
      ];
      // Deduplicate movements by source and referenceNo
      const seenMov = new Set<string>();
      const movements = rawMovements.filter((m) => {
        const k = `${m.source}-${m.referenceNo}-${m.debit}-${m.credit}-${m.entryDate}`;
        if (seenMov.has(k)) return false;
        seenMov.add(k);
        return true;
      });

      const calcDebit = movements.reduce((s, m) => s + m.debit, 0);
      const calcCredit = movements.reduce((s, m) => s + m.credit, 0);
      const openBal = toNumber(account.opening_balance);
      const currBal = calcDebit > 0 || calcCredit > 0 ? openBal + calcDebit - calcCredit : toNumber(account.current_balance);
      const isCountryAccount = ALLOWED_COUNTRY_ACCOUNT_CODES.includes((account.code ?? "").toUpperCase());

      return {
        accountId: account.id,
        accountCode: account.code ?? account.account_number ?? account.id,
        rawAccountCode: account.code ?? null,
        customerNumber: account.customer_number ?? null,
        countrySerialNumber: account.country_serial_number ?? "-",
        branchSerialNumber: account.branch_serial_number ?? "-",
        manualReferenceNumber: account.manual_reference_number ?? null,
        serialLevels: buildSerialLevels(account, visibleSerialLevelsFor(session)),
        accountName: account.name ?? "-",
        journalCode: account.ledger_code ?? account.code ?? "-",
        ledgerId: account.ledger_id ?? null,
        ledgerName: account.ledger_name ?? null,
        ledgerStatus: account.ledger_is_active === false ? "inactive" : "active",
        ledgerCurrency: account.ledger_currency ?? account.currency ?? "-",
        branchType,
        branchName,
        mainBranchName: account.country_branch_name ?? "-",
        cityBranchName: account.city_name ?? "-",
        branchCode,
        creatorName,
        creatorCode,
        createdBy: creatorName,
        countryId: account.country_id,
        countryName: account.country_name ?? "-",
        countryCode: account.country_code ?? "-",
        stateName: "-",
        stateCode: "-",
        cityId: account.city_branch_id,
        cityName: account.city_name ?? "-",
        cityCode: account.city_code ?? "-",
        currency: account.currency ?? "-",
        accountCategory: account.category_name || (account.ea_category ? String(account.ea_category) : null) || titleCase(account.kind ?? "account") || "General",
        categoryCode: account.category_code || account.ea_category || "-",
        subType: account.category_account_type || (isCountryAccount ? "Inter-Country Clearing" : account.is_control_account ? "Control Account" : "Business Account"),
        isCountryAccount,
        status: account.status ?? "active",
        createdAt: account.creation_date || account.created_at,
        openingBalance: openBal,
        debitTotal: calcDebit,
        creditTotal: calcCredit,
        currentBalance: currBal,
        linkedLedgerCount: account.ledger_id ? 1 : 0,
        journalActivityCount: movements.length,
        latestJournalNo: movements[0]?.referenceNo ?? account.ledger_code ?? account.code ?? null,
        latestActivityAt: movements[0]?.entryDate ?? account.updated_at ?? account.created_at,
        companyName,
        companyCode: account.company_id ? parseIdPrefix(account.company_id) : "-",
        companyOwner: account.company_owner_name ?? "-",
        bankName: account.bank_name ? `${account.bank_name}${account.bank_branch_name ? ` (${account.bank_branch_name})` : ""}` : "-",
        warehouseName: "-",
        ownerName: account.company_owner_name ?? account.customer_name ?? "-",
        mobile: contactsList.find((item: any) => String(item?.type ?? "").toLowerCase().includes("mobile"))?.value ?? account.bank_phone ?? null,
        whatsapp: contactsList.find((item: any) => String(item?.type ?? "").toLowerCase().includes("whatsapp"))?.value ?? null,
        email: contactsList.find((item: any) => String(item?.type ?? "").toLowerCase().includes("email"))?.value ?? account.bank_email ?? null,
        recentActivityLabel: movements.length > 0 ? `Transaction: ${movements[0].referenceNo}` : null,
        recentActivityAt: movements[0]?.entryDate ?? account.updated_at ?? account.created_at,
        accountSerialNumber: Number(account.account_serial_number ?? 0),
        branchAccountSequence: Number(account.branch_account_sequence ?? 0),
        recentMovements: movements,
        contacts: contactsList
      };
    });

    await attachAccountLocationAndDates(filtered as Array<any>);

    const q = normalizeSearch(effectiveQuery.q ?? "");
    // A name typed in another language still finds the account: ids whose stored translation matches.
    const nameMatchIds = q ? await translationMatchSet("enterprise_accounts", ["name"], effectiveQuery.q ?? "") : null;
    const rowsFiltered = q
      ? filtered.filter((row) =>
          nameMatchIds?.has(row.accountId) ||
          normalizeSearch(
            [
              row.accountCode,
              row.rawAccountCode,
              row.customerNumber,
              row.countrySerialNumber,
              row.branchSerialNumber,
              row.manualReferenceNumber ?? "",
              row.accountName,
              row.journalCode,
              row.ledgerName,
              row.branchName,
              row.branchCode,
              row.countryName,
              row.countryCode,
              row.cityName,
              row.cityCode,
              row.branchType,
              row.currency,
              row.accountCategory,
              row.subType,
              row.status,
              row.companyName,
              row.companyCode,
              row.companyOwner,
              row.latestJournalNo ?? "",
              row.recentActivityLabel ?? ""
            ]
              .filter(Boolean)
              .join(" ")
          ).includes(q)
        )
      : filtered;

    const summary = {
      totalAccounts: rowsFiltered.length,
      activeAccounts: rowsFiltered.filter((row) => row.status === "active").length,
      countryAccounts: rowsFiltered.filter((row) => row.branchType === "Country").length,
      branchAccounts: rowsFiltered.filter((row) => row.branchType === "Main Branch" || row.branchType === "City Branch").length,
      adminAccounts: rowsFiltered.filter((row) => row.branchType === "Super Admin").length,
      totalLedgers: rowsFiltered.reduce((sum, row) => sum + row.linkedLedgerCount, 0),
      activeLedgers: rowsFiltered.filter((row) => row.ledgerStatus === "active").length,
      openingBalanceTotal: rowsFiltered.reduce((sum, row) => sum + row.openingBalance, 0),
      debitTotal: rowsFiltered.reduce((sum, row) => sum + row.debitTotal, 0),
      creditTotal: rowsFiltered.reduce((sum, row) => sum + row.creditTotal, 0),
      currentBalanceTotal: rowsFiltered.reduce((sum, row) => sum + row.currentBalance, 0),
      journalActivityTotal: rowsFiltered.reduce((sum, row) => sum + row.journalActivityCount, 0),
      recentUpdates: rowsFiltered.filter((row) => row.latestActivityAt && new Date(row.latestActivityAt).getTime() >= Date.now() - 1000 * 60 * 60 * 24 * 7).length
    };

    return {
      summary,
      workspace: {
        companyId: null,
        companyName: rowsFiltered[0]?.companyName ?? "-",
        companyCode: rowsFiltered[0]?.companyCode ?? "-",
        companyOwner: rowsFiltered[0]?.companyOwner ?? "-"
      },
      rows: rowsFiltered,
      userScope: {
        isSuperAdmin: Boolean(session.isSuperAdmin),
        roles: session.roles,
        countryIds: session.countryIds,
        countryBranchIds: session.countryBranchIds,
        cityBranchIds: session.cityBranchIds,
        operationalDomains: session.operationalDomains,
        isShippingDomainOnly: isShippingDomainOnly(session),
      },
      generatedAt: new Date().toISOString()
    };
  });

  if (!viaPg) {
    throw new Error("DATABASE_URL is not configured for local account report fallback.");
  }
  await localizeAccountNames(viaPg.rows, effectiveQuery.language);
  // Batch 2/3 for the local-PG fallback path: localize the composite Branch/City/Country and
  // linked Company display strings with the phrase translator (approved place/business terms
  // translate, proper/unknown words stay). Mirrors the Supabase path below.
  const tpFallback = await getPhraseTranslator(effectiveQuery.language);
  // Translate only the human-readable NAME, never a trailing "(CODE)" identifier.
  const tpHead = (v: string) => {
    const s = (v ?? "").toString();
    const i = s.indexOf(" (");
    return i === -1 ? tpFallback(s) : tpFallback(s.slice(0, i)) + s.slice(i);
  };
  for (const r of viaPg.rows) {
    r.branchName = tpHead(r.branchName);
    r.mainBranchName = tpHead(r.mainBranchName);
    r.cityBranchName = tpHead(r.cityBranchName);
    r.cityName = tpFallback(r.cityName);
    r.countryName = translateCountry(r.countryName, effectiveQuery.language);
    if (r.companyName && r.companyName !== "-") r.companyName = tpFallback(r.companyName);
  }
  return viaPg;
}

/**
 * Display only: the account's own address (country / state / city, the place saved on the account) and its
 * first / last entry dates. Older databases may lack the address columns: then the location stays empty.
 * A missing city or state falls back to the account's branch city, so a row is never left without a place.
 */
async function attachAccountLocationAndDates(rows: Array<any>) {
  for (const row of rows) {
    const dates = (row.recentMovements ?? []).map((m: any) => String(m.entryDate ?? "").slice(0, 10)).filter(Boolean).sort();
    row.firstEntryDate = dates[0] ?? null;
    row.lastEntryDate = dates[dates.length - 1] ?? null;
  }
  const ids = rows.map((r) => r.accountId).filter(Boolean);
  if (ids.length === 0) return;
  let found: Array<{ id: string; address_country: string | null; address_state: string | null; address_city: string | null }> | null = null;
  try {
    found = await withLocalPg(async (sql) => (await sql`
      select ea.id, ac.name as address_country, sp.name as address_state, ci.name as address_city
      from public.enterprise_accounts ea
      left join public.countries ac on ac.id = ea.address_country_id
      left join public.states_provinces sp on sp.id = ea.address_state_id
      left join public.cities ci on ci.id = ea.address_city_id
      where ea.id = any(${ids}::uuid[]);
    `) as unknown as Array<any>);
  } catch {
    found = null;
  }
  if (!found) {
    try {
      const sb = createSupabaseAdminClient() as any;
      const { data } = await sb.from("enterprise_accounts").select("id, address_country_id, address_state_id, address_city_id").in("id", ids);
      const list = (data ?? []) as Array<any>;
      const pick = async (table: string, key: string) => {
        const want = [...new Set(list.map((r) => r[key]).filter(Boolean))];
        if (want.length === 0) return new Map<string, string>();
        const { data: names } = await sb.from(table).select("id, name").in("id", want);
        return new Map(((names ?? []) as Array<any>).map((n) => [n.id, n.name]));
      };
      const [cn, st, ct] = await Promise.all([pick("countries", "address_country_id"), pick("states_provinces", "address_state_id"), pick("cities", "address_city_id")]);
      found = list.map((r) => ({ id: r.id, address_country: cn.get(r.address_country_id) ?? null, address_state: st.get(r.address_state_id) ?? null, address_city: ct.get(r.address_city_id) ?? null }));
    } catch {
      found = [];
    }
  }
  const byId = new Map(found.map((a) => [a.id, a]));
  for (const row of rows) {
    const a = byId.get(row.accountId);
    const branchCity = row.cityName && row.cityName !== "-" ? row.cityName : null;
    row.addressCountry = a?.address_country ?? null;
    row.addressState = a?.address_state ?? null;
    row.addressCity = a?.address_city ?? (a?.address_country && a.address_country !== row.countryName ? null : branchCity);
  }
}

export async function GET(request: NextRequest) {
  try {
    let session = await requireErpSession();
    const reqLang = await getRequestLanguage(
      request.nextUrl.searchParams.get("language") || request.nextUrl.searchParams.get("lang")
    );
    const query = querySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      scope: request.nextUrl.searchParams.get("scope") ?? undefined,
      countryId: request.nextUrl.searchParams.get("countryId") ?? undefined,
      countryBranchId: request.nextUrl.searchParams.get("countryBranchId") ?? undefined,
      cityBranchId: request.nextUrl.searchParams.get("cityBranchId") ?? undefined,
      status: request.nextUrl.searchParams.get("status") ?? undefined,
      fromDate: request.nextUrl.searchParams.get("fromDate") ?? undefined,
      toDate: request.nextUrl.searchParams.get("toDate") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
      language: reqLang
    });
    const effectiveQuery = { ...query, language: reqLang };

    const isDomainSuperAdmin = Boolean(
      session.roles?.some((r) => (DOMAIN_SUPER_ADMIN_ROLES as readonly string[]).includes(r))
    );

    if (!session.isSuperAdmin && !isDomainSuperAdmin) {
      if (effectiveQuery.countryId && session.countryIds && session.countryIds.length > 0 && !session.countryIds.includes(effectiveQuery.countryId)) {
        return apiError("FORBIDDEN", "Access denied to requested country", 403);
      }
      if (effectiveQuery.cityBranchId && session.cityBranchIds && session.cityBranchIds.length > 0 && !session.cityBranchIds.includes(effectiveQuery.cityBranchId)) {
        return apiError("FORBIDDEN", "Access denied to requested branch", 403);
      }
      if (effectiveQuery.countryBranchId && session.countryBranchIds && session.countryBranchIds.length > 0 && !session.countryBranchIds.includes(effectiveQuery.countryBranchId)) {
        return apiError("FORBIDDEN", "Access denied to requested main branch", 403);
      }

      const isCountryScope = session.roles.includes("country_admin") || session.roles.includes("country_user");
      const isMainBranchScope = session.roles.includes("main_branch_admin");

      if (isCountryScope) {
        if (!effectiveQuery.countryId && session.countryIds.length === 1) {
          effectiveQuery.countryId = session.countryIds[0];
        }
      } else if (isMainBranchScope) {
        if (!effectiveQuery.countryBranchId && session.countryBranchIds.length === 1) {
          effectiveQuery.countryBranchId = session.countryBranchIds[0];
        }
        if (!effectiveQuery.countryId && session.countryIds.length === 1) {
          effectiveQuery.countryId = session.countryIds[0];
        }
      } else {
        if (!effectiveQuery.cityBranchId && session.cityBranchIds.length === 1) {
          effectiveQuery.cityBranchId = session.cityBranchIds[0];
        }
        if (!effectiveQuery.countryBranchId && session.countryBranchIds.length === 1) {
          effectiveQuery.countryBranchId = session.countryBranchIds[0];
        }
        if (!effectiveQuery.countryId && session.countryIds.length === 1) {
          effectiveQuery.countryId = session.countryIds[0];
        }
      }
    }

    authorizeApiScope(session, {
      resource: "accounts",
      action: "read",
      countryId: effectiveQuery.countryId ?? null,
      countryBranchId: effectiveQuery.countryBranchId ?? null,
      cityBranchId: effectiveQuery.cityBranchId ?? null
    });

    if (request.nextUrl.searchParams.get("register") === "own") session = ownBranchOnly(session);

    await withLocalPg((sql) => ensureCoreMasterAccounts(sql)).catch(() => null);

    let supabase: any;
    try {
      supabase = createSupabaseAdminClient() as any;
    } catch (error) {
      if (isMissingPrivilegedSupabaseKey(error)) {
        const fallback = await buildAccountsReportViaLocalPg(session, effectiveQuery);
        return apiOk(fallback);
      }
      throw error;
    }
    const sessionUserIdIsUuid = uuidSchema.safeParse(session.userId).success;


    let accountQuery = supabase
      .from("enterprise_accounts")
      .select(
        "id, scope, country_id, country_branch_id, city_branch_id, parent_id, customer_id, company_id, bank_id, code, account_number, customer_number, account_serial_number, country_serial_number, branch_serial_number, manual_reference_number, super_admin_serial, country_serial, branch_serial, creation_date, branch_code, branch_account_sequence, name, kind, category, category_id, currency, opening_balance, current_balance, status, is_control_account, contacts, created_by, created_at, updated_at"
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (!session.isSuperAdmin) {
      accountQuery = accountQuery.neq("scope", "super_admin");
      if (session.countryIds?.length) {
        accountQuery = accountQuery.in("country_id", session.countryIds);
      }
      const hierarchyParts: string[] = [];
      if (session.cityBranchIds?.length) {
        hierarchyParts.push(`city_branch_id.in.(${session.cityBranchIds.join(",")})`);
      }
      if (session.countryBranchIds?.length) {
        hierarchyParts.push(`and(city_branch_id.is.null,country_branch_id.in.(${session.countryBranchIds.join(",")}))`);
      }
      if (session.countryIds?.length) {
        hierarchyParts.push(`and(city_branch_id.is.null,country_branch_id.is.null,country_id.in.(${session.countryIds.join(",")}))`);
      }
      if (hierarchyParts.length > 0) {
        accountQuery = accountQuery.or(hierarchyParts.join(","));
      }

      if (isShippingDomainOnly(session)) {
        accountQuery = accountQuery.in("operational_domain", ["shipping", "both"]);
      } else if (!sessionInDomain(session, "shipping")) {
        accountQuery = accountQuery.or("operational_domain.is.null,operational_domain.in.(business,both)");
      }
    }

    if (effectiveQuery.scope) accountQuery = accountQuery.eq("scope", effectiveQuery.scope);
    if (effectiveQuery.countryId) accountQuery = accountQuery.eq("country_id", effectiveQuery.countryId);
    if (effectiveQuery.countryBranchId) accountQuery = accountQuery.eq("country_branch_id", effectiveQuery.countryBranchId);
    if (effectiveQuery.cityBranchId) accountQuery = accountQuery.eq("city_branch_id", effectiveQuery.cityBranchId);
    if (effectiveQuery.status !== "all") accountQuery = accountQuery.eq("status", effectiveQuery.status);
    if (effectiveQuery.fromDate) accountQuery = accountQuery.gte("created_at", `${effectiveQuery.fromDate}T00:00:00.000Z`);
    if (effectiveQuery.toDate) accountQuery = accountQuery.lte("created_at", `${effectiveQuery.toDate}T23:59:59.999Z`);

    // Four independent requests: together they take the time of one. The two country-ledger reads are optional, as below.
    const optionalRead = async (read: () => PromiseLike<any>): Promise<{ data: any[] | null }> => {
      try { return await read(); } catch (err) { console.warn("Failed to load core country accounts alongside branch accounts:", err); return { data: null }; }
    };
    const [profileRes, accountRes, coreCountryRes, standaloneRes] = await Promise.all([
      sessionUserIdIsUuid
        ? supabase.from("profiles").select("id, full_name, default_company_id").eq("id", session.userId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      accountQuery.limit(effectiveQuery.limit),
      optionalRead(() => supabase
        .from("enterprise_accounts")
        .select(
          "id, scope, country_id, country_branch_id, city_branch_id, parent_id, customer_id, company_id, bank_id, code, account_number, customer_number, account_serial_number, country_serial_number, branch_serial_number, manual_reference_number, super_admin_serial, country_serial, branch_serial, creation_date, branch_code, branch_account_sequence, name, kind, category, category_id, currency, opening_balance, current_balance, status, is_control_account, contacts, created_by, created_at, updated_at"
        )
        .is("deleted_at", null)
        .in("code", ALLOWED_COUNTRY_ACCOUNT_CODES)
        .limit(20)),
      optionalRead(() => supabase
        .from("ledgers")
        .select("id, enterprise_account_id, code, name, currency, country_id, is_active, created_at, updated_at")
        .is("deleted_at", null)
        .in("code", ALLOWED_COUNTRY_ACCOUNT_CODES)
        .limit(20)),
    ]);

    if (profileRes.error) throw new Error(profileRes.error.message);
    if (accountRes.error) throw new Error(accountRes.error.message);

    const accountRows = await filterInvestmentRows(session, "account", (accountRes.data ?? []) as EnterpriseAccountRow[], (r) => r.id);
    try {
      const { data: coreCountryData } = coreCountryRes;
      const existingCodes = new Set(accountRows.map((r) => r.code));
      // A report carries balances: another country's clearing ledger is Super Admin only.
      const ownCountry = (cid: string | null | undefined) =>
        session.isSuperAdmin ||
        isDomainSuperAdmin ||
        (!!cid && session.countryIds.includes(cid) && !session.cityBranchIds?.length && !session.countryBranchIds?.length);
      if (coreCountryData && coreCountryData.length > 0) {
        for (const coreAcc of coreCountryData as EnterpriseAccountRow[]) {
          if (!ownCountry(coreAcc.country_id)) continue;
          if (!existingCodes.has(coreAcc.code)) {
            accountRows.push(coreAcc);
            existingCodes.add(coreAcc.code);
          }
        }
      }

      // Also load standalone country ledgers from public.ledgers (e.g. CT-INTER-* in production DB)
      const { data: standaloneLedgers } = standaloneRes;

      if (standaloneLedgers && standaloneLedgers.length > 0) {
        for (const sled of standaloneLedgers) {
          if (!ownCountry(sled.country_id)) continue;
          if (!existingCodes.has(sled.code)) {
            const syntheticAcc: EnterpriseAccountRow = {
              id: sled.id,
              scope: "country",
              country_id: sled.country_id ?? null,
              country_branch_id: null,
              city_branch_id: null,
              parent_id: null,
              customer_id: null,
              company_id: null,
              bank_id: null,
              code: sled.code,
              account_number: sled.code,
              customer_number: `CUST-${sled.code}`,
              account_serial_number: 0,
              country_serial_number: "-",
              branch_serial_number: "-",
              manual_reference_number: sled.code,
              creation_date: sled.created_at,
              branch_code: null,
              branch_account_sequence: 0,
              name: sled.name,
              kind: "asset",
              currency: sled.currency || "USD",
              opening_balance: 0,
              current_balance: 0,
              status: sled.is_active ? "active" : "archived",
              is_control_account: true,
              contacts: [],
              created_at: sled.created_at,
              updated_at: sled.updated_at,
            };
            accountRows.push(syntheticAcc);
            existingCodes.add(sled.code);
          }
        }
      }
    } catch (err) {
      console.warn("Failed to load core country accounts alongside branch accounts:", err);
    }
    const accountIds = accountRows.map((row) => row.id);

    // Helper to chunk arrays to avoid URL length limits (> 16KB)
    async function fetchInChunks<T>(items: string[], chunkSize: number, fetcher: (chunk: string[]) => Promise<{ data: T[] | null; error: any }>) {
      if (!items.length) return { data: [], error: null };
      const results: T[] = [];
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const res = await fetcher(chunk);
        if (res.error) return { data: null, error: res.error };
        if (res.data) results.push(...res.data);
      }
      return { data: results, error: null };
    }

    // Account/company name localization is handled in one batch after row assembly via the
    // central resolver (localizeAccountNames / localizeRecordNames) — no per-row translation
    // prefetch needed here anymore.
    // These four reads are independent HTTP requests (unlike the single-connection local-pg path above), so they run together:
    // the register waited ~20s for ~18 sequential round trips. Same queries, same results.
    // Ledgers first: a journal line often carries only its ledger_id (never the account id), so the
    // line reads below must look for the linked ledger ids too — otherwise the register shows 0.00.
    const ledgerRes = await fetchInChunks(accountIds, 150, async (chunk) => {
      return supabase
        .from("ledgers")
        .select("id, enterprise_account_id, parent_ledger_id, code, name, currency, opening_balance, current_balance, debit_total, credit_total, normal_balance, is_active, created_at, updated_at")
        .is("deleted_at", null)
        .or(`enterprise_account_id.in.(${chunk.join(",")}),id.in.(${chunk.join(",")})`);
    });
    const lineOwnerIds = [...new Set([...accountIds, ...(((ledgerRes.data ?? []) as Array<{ id: string }>).map((l) => l.id))])];
    const [postingRes, roznamchaLineRes, auditRes, reversedPairIds] = await Promise.all([
      fetchInChunks(lineOwnerIds, 150, async (chunk) => {
        return supabase
          .from("ledger_posting_lines")
          .select("id, enterprise_account_id, ledger_id, batch_id, debit, credit, currency, usd_rate, usd_amount, created_at")
          .or(`enterprise_account_id.in.(${chunk.join(",")}),ledger_id.in.(${chunk.join(",")})`);
      }),
      fetchInChunks(lineOwnerIds, 150, async (chunk) => {
        return supabase
          .from("roznamcha_lines")
          .select("id, enterprise_account_id, ledger_id, roznamcha_entry_id, debit, credit, currency, usd_rate, usd_amount")
          .or(`enterprise_account_id.in.(${chunk.join(",")}),ledger_id.in.(${chunk.join(",")})`);
      }),
      fetchInChunks(accountIds, 150, async (chunk) => {
        return supabase
          .from("audit_logs")
          .select("entity_id, entity_table, action, created_at")
          .in("entity_id", chunk)
          .in("entity_table", ["enterprise_accounts", "ledgers"]);
      }),
      // A cancelled entry and its reversal are left out together, exactly as the account statement does.
      matchedReversalPairEntryIds(supabase).catch(() => new Set<string>()),
    ]);

    if (ledgerRes.error) throw new Error(ledgerRes.error.message);
    if (postingRes.error) throw new Error(postingRes.error.message);
    if (roznamchaLineRes.error) throw new Error(roznamchaLineRes.error.message);
    if (auditRes.error) throw new Error(auditRes.error.message);

    const ledgers = (ledgerRes.data ?? []) as LedgerRow[];
    // A line can match twice (its account id in one chunk, its ledger id in another): keep it once.
    const onceById = <T extends { id?: string | null }>(list: T[]) => {
      const seen = new Set<string>();
      return list.filter((row) => !row.id || (seen.has(row.id) ? false : (seen.add(row.id), true)));
    };
    const postingLines = onceById((postingRes.data ?? []) as Array<PostingLineRow & { id?: string | null }>);
    const rozLines = onceById((roznamchaLineRes.data ?? []) as Array<RoznamchaLineRow & { id?: string | null }>);
    const audits = (auditRes.data ?? []) as AuditRow[];

    const batchIds = [...new Set(postingLines.map((row) => row.batch_id).filter((value): value is string => Boolean(value)))];
    const entryIds = [...new Set(rozLines.map((row) => row.roznamcha_entry_id).filter((value): value is string => Boolean(value)))];

    const [postingBatchRes, roznamchaEntryRes] = await Promise.all([
      fetchInChunks(batchIds, 150, async (chunk) => {
        return supabase.from("ledger_posting_batches").select("id, reference_no, entry_date, status, created_at").is("deleted_at", null).in("id", chunk);
      }),
      fetchInChunks(entryIds, 150, async (chunk) => {
        return supabase.from("roznamcha_entries").select("id, voucher_no, entry_date, status, created_at").is("deleted_at", null).in("id", chunk);
      }),
    ]);

    if (postingBatchRes.error) throw new Error(postingBatchRes.error.message);
    if (roznamchaEntryRes.error) throw new Error(roznamchaEntryRes.error.message);

    const postingBatches = (postingBatchRes.data ?? []) as PostingBatchRow[];
    const rozEntries = (roznamchaEntryRes.data ?? []) as RoznamchaEntryRow[];

    const countryIds = [...new Set(accountRows.map((row) => row.country_id).filter((value): value is string => Boolean(value)))];
    const countryBranchIds = [...new Set(accountRows.map((row) => row.country_branch_id).filter((value): value is string => Boolean(value)))];
    const cityBranchIds = [...new Set(accountRows.map((row) => row.city_branch_id).filter((value): value is string => Boolean(value)))];
    const customerIds = [...new Set(accountRows.map((row) => row.customer_id).filter((value): value is string => Boolean(value)))];
    const companyIds = [...new Set(accountRows.map((row) => row.company_id).filter((value): value is string => Boolean(value)))];
    const bankIds = [...new Set(accountRows.map((row) => row.bank_id).filter((value): value is string => Boolean(value)))];
    const creatorIds = [...new Set(accountRows.map((row: any) => row.created_by).filter((value: any): value is string => Boolean(value)))];

    const [countriesRes, countryBranchesRes, cityBranchesRes, companyRes, customersRes, companiesListRes, banksListRes, creatorsRes, categoriesRes] = await Promise.all([
      fetchInChunks(countryIds, 150, async (chunk) => supabase.from("countries").select("id, name, iso2, currency_code").in("id", chunk)),
      fetchInChunks(countryBranchIds, 150, async (chunk) => supabase.from("country_branches").select("id, country_id, name, code, local_currency, status").in("id", chunk)),
      fetchInChunks(cityBranchIds, 150, async (chunk) => supabase.from("city_branches").select("id, country_id, country_branch_id, city_name, name, code, local_currency, status").in("id", chunk)),
      profileRes.data?.default_company_id ? supabase.from("companies").select("id, name, legal_name, base_currency, created_at, updated_at").eq("id", profileRes.data.default_company_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      fetchInChunks(customerIds, 150, async (chunk) => supabase.from("customers").select("id, customer_name").in("id", chunk)),
      fetchInChunks(companyIds, 150, async (chunk) => supabase.from("companies").select("id, name, legal_name").in("id", chunk)),
      fetchInChunks(bankIds, 150, async (chunk) => supabase.from("banks").select("id, bank_name, branch_name, account_number, phone, email").in("id", chunk)),
      fetchInChunks(creatorIds, 150, async (chunk) => supabase.from("profiles").select("id, full_name, user_code").in("id", chunk)),
      supabase.from("account_categories").select("id, code, name, description, account_type")
    ]);

    if (countriesRes.error) throw new Error(countriesRes.error.message);
    if (countryBranchesRes.error) throw new Error(countryBranchesRes.error.message);
    if (cityBranchesRes.error) throw new Error(cityBranchesRes.error.message);
    if (companyRes.error) throw new Error(companyRes.error.message);
    if (customersRes.error) throw new Error(customersRes.error.message);
    if (creatorsRes.error) throw new Error(creatorsRes.error.message);

    const categoryLookup = new Map(((categoriesRes.data ?? []) as any[]).map((row) => [row.id, row]));
    const categoryCodeLookup = new Map(((categoriesRes.data ?? []) as any[]).map((row) => [String(row.code || "").toUpperCase(), row]));

    const countries = (countriesRes.data ?? []) as Array<{ id: string; name: string; iso2: string | null; currency_code: string }>;
    const countryBranches = (countryBranchesRes.data ?? []) as Array<{
      id: string;
      country_id: string;
      name: string;
      code: string;
      local_currency: string;
      status: string;
    }>;
    const cityBranches = (cityBranchesRes.data ?? []) as Array<{
      id: string;
      country_id: string;
      country_branch_id: string;
      city_name: string;
      name: string;
      code: string;
      local_currency: string;
      status: string;
    }>;
    const customers = (customersRes.data ?? []) as Array<{ id: string; customer_name: string }>;
    const company = companyRes.data as { id: string; name: string; legal_name: string | null; base_currency: string } | null;
    const profile = profileRes.data as { id: string; full_name: string | null; default_company_id: string | null } | null;

    const countryLookup = new Map(countries.map((row) => [row.id, row] as const));
    const countryBranchLookup = new Map(countryBranches.map((row) => [row.id, row] as const));
    const cityBranchLookup = new Map(cityBranches.map((row) => [row.id, row] as const));
    const ledgerLookup = new Map<string, LedgerRow>();
    for (const row of ledgers) {
      if (row.enterprise_account_id) ledgerLookup.set(row.enterprise_account_id, row);
      if (row.id) ledgerLookup.set(row.id, row);
      if (row.code) ledgerLookup.set(row.code, row);
    }
    const customerLookup = new Map(customers.map((row) => [row.id, row.customer_name] as const));
    const companiesLookup = new Map(((companiesListRes.data ?? []) as any[]).map((row) => [row.id, row]));
    const banksLookup = new Map(((banksListRes.data ?? []) as any[]).map((row) => [row.id, row]));
    const creatorsLookup = new Map(((creatorsRes.data ?? []) as any[]).map((row) => [row.id, row]));

    const postingByAccount = new Map<string, PostingLineRow[]>();
    for (const line of postingLines) {
      const key = line.enterprise_account_id || line.ledger_id;
      if (!key) continue;
      const list = postingByAccount.get(key) ?? [];
      list.push(line);
      postingByAccount.set(key, list);
    }

    const rozByAccount = new Map<string, RoznamchaLineRow[]>();
    for (const line of rozLines) {
      const key = line.enterprise_account_id || line.ledger_id;
      if (!key) continue;
      const list = rozByAccount.get(key) ?? [];
      list.push(line);
      rozByAccount.set(key, list);
    }

    const batchLookup = new Map(postingBatches.map((row) => [row.id, row] as const));
    const rozLookup = new Map(rozEntries.map((row) => [row.id, row] as const));

    const auditByEntity = new Map<string, AuditRow[]>();
    for (const row of audits) {
      if (!row.entity_id) continue;
      const list = auditByEntity.get(row.entity_id) ?? [];
      list.push(row);
      auditByEntity.set(row.entity_id, list);
    }

    const rows = accountRows.map((account) => {
      const linkedLedger = ledgerLookup.get(account.id) ?? (account.code ? ledgerLookup.get(account.code) : null) ?? null;
      // Only lines of a live (not deleted) voucher count, as in the account's own statement.
      const postingMovements = [
        ...(postingByAccount.get(account.id) ?? []),
        ...(linkedLedger?.id && linkedLedger.id !== account.id ? postingByAccount.get(linkedLedger.id) ?? [] : [])
      ].filter((line) => batchLookup.has(line.batch_id));
      const rozMovements = [
        ...(rozByAccount.get(account.id) ?? []),
        ...(linkedLedger?.id && linkedLedger.id !== account.id ? rozByAccount.get(linkedLedger.id) ?? [] : [])
      ].filter((line) => rozLookup.has(line.roznamcha_entry_id) && !reversedPairIds.has(line.roznamcha_entry_id));
      const allMovements = [
        ...postingMovements.map((line) => ({
          source: "ledger" as const,
          id: line.batch_id,
          createdAt: line.created_at,
          referenceNo: batchLookup.get(line.batch_id)?.reference_no ?? null,
          entryDate: batchLookup.get(line.batch_id)?.entry_date ?? line.created_at.slice(0, 10),
          debit: toNumber(line.debit),
          credit: toNumber(line.credit),
          currency: line.currency,
          usdRate: toNumber(line.usd_rate),
          usdAmount: toNumber(line.usd_amount)
        })),
        ...rozMovements.map((line) => ({
          source: "roznamcha" as const,
          id: line.roznamcha_entry_id,
          createdAt: `${rozLookup.get(line.roznamcha_entry_id)?.entry_date ?? account.created_at.slice(0, 10)}T00:00:00.000Z`,
          referenceNo: rozLookup.get(line.roznamcha_entry_id)?.voucher_no ?? null,
          entryDate: rozLookup.get(line.roznamcha_entry_id)?.entry_date ?? account.created_at.slice(0, 10),
          debit: toNumber(line.debit),
          credit: toNumber(line.credit),
          currency: line.currency,
          usdRate: toNumber(line.usd_rate),
          usdAmount: toNumber(line.usd_amount)
        }))
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const accountAudits = (auditByEntity.get(account.id) ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const latestAudit = accountAudits[0] ?? null;

      const debitTotal = allMovements.reduce((sum, row) => sum + row.debit, 0);
      const creditTotal = allMovements.reduce((sum, row) => sum + row.credit, 0);
      const latestMovement = allMovements[0] ?? null;
      const latestJournalNo = latestMovement?.referenceNo ?? linkedLedger?.code ?? account.code;
      const latestActivityAt = latestMovement?.createdAt ?? latestAudit?.created_at ?? account.updated_at;
      const journalActivityCount = new Set(allMovements.map((row) => `${row.source}:${row.id}`)).size;

      const country = account.country_id ? countryLookup.get(account.country_id) ?? null : null;
      const countryBranch = account.country_branch_id ? countryBranchLookup.get(account.country_branch_id) ?? null : null;
      const cityBranch = account.city_branch_id ? cityBranchLookup.get(account.city_branch_id) ?? null : null;
      // Raw name; the account name is localized in one batch below through the central
      // 3-tier resolver (localizeAccountNames). Used here only for the control-account bank label.
      const accountName = account.name;
      const translatedCityName = cityBranch?.city_name ?? "-";

      const branchType =
        account.scope === "super_admin"
          ? "Super Admin"
          : account.scope === "country"
            ? "Country"
            : account.scope === "main_branch"
              ? "Main Branch"
              : "City Branch";

      const branchName =
        account.scope === "super_admin"
          ? "Super Admin Workspace"
          : account.scope === "country"
            ? (country?.name ? `${country.name} Main Branch` : "-")
            : account.scope === "main_branch"
              ? (countryBranch?.name || (country?.name ? `${country.name} Main Branch` : "-"))
              : (cityBranch?.name || (cityBranch?.city_name ? `${cityBranch.city_name} Branch` : "-"));

      const mainBranchName =
        account.scope === "city_branch"
          ? account.country_branch_id
            ? countryBranchLookup.get(account.country_branch_id)?.name ?? "-"
            : "-"
          : account.scope === "main_branch"
            ? countryBranch?.name ?? "-"
            : account.scope === "country"
              ? country?.name ?? "-"
              : "Super Admin Workspace";

      const cityBranchName = account.scope === "city_branch" ? cityBranch?.name ?? cityBranch?.city_name ?? "-" : "-";

      const branchCode =
        account.scope === "super_admin"
          ? "SUPER"
          : account.scope === "country"
            ? country?.iso2 ?? "-"
            : account.scope === "main_branch"
              ? countryBranch?.code ?? ((account.branch_code && account.branch_code !== "BRANCH") ? account.branch_code : null) ?? (country?.iso2 ? `${country.iso2}-MAIN` : "MAIN")
              : cityBranch?.code ?? ((account.branch_code && account.branch_code !== "BRANCH") ? account.branch_code : null) ?? countryBranch?.code ?? country?.iso2 ?? "-";

      const creator = (account as any).created_by ? creatorsLookup.get((account as any).created_by) : null;
      const creatorName = creator?.full_name || "Super Admin";
      const creatorCode = creator?.user_code || "-";

      const linkedComp = account.company_id ? companiesLookup.get(account.company_id) : null;
      const linkedBnk = account.bank_id ? banksLookup.get(account.bank_id) : null;
      const contactsList = Array.isArray(account.contacts) ? account.contacts : [];
      const findContact = (prefix: string) => contactsList.find(c => c?.type?.toLowerCase()?.includes(prefix))?.value ?? null;

      const mobileVal = findContact("mobile") || findContact("phone") || linkedBnk?.phone || "-";
      const whatsappVal = findContact("whatsapp") || findContact("wa") || mobileVal;
      const emailVal = findContact("email") || linkedBnk?.email || "-";
      const custNameFromId = account.customer_id ? customerLookup.get(account.customer_id) ?? null : null;
      const ownerVal = 
        findContact("owner") ||
        findContact("customer") ||
        findContact("contact") ||
        (account as any).customer_name ||
        custNameFromId ||
        (account as any).owner_name ||
        (account as any).contact_name ||
        (account as any).company_owner_name ||
        linkedComp?.owner_name ||
        linkedComp?.contact_person ||
        "-";
      const warehouseVal = findContact("warehouse") || "-";
      const bankVal = linkedBnk?.bank_name || "-";
      // Linked company name (raw); only genuine linked company or '-'
      const companyVal = linkedComp?.name || linkedComp?.legal_name || (account as any).company_name || "-";

      const catId = (account as any).category_id;
      const rawCat = (account as any).category;
      const catObj = catId ? categoryLookup.get(catId) : rawCat ? categoryCodeLookup.get(String(rawCat).toUpperCase()) : null;
      const resolvedCategory = catObj?.name || (rawCat ? String(rawCat) : null) || titleCase(account.kind) || "General";
      const resolvedSubType = catObj?.account_type || (ALLOWED_COUNTRY_ACCOUNT_CODES.includes((account.code ?? "").toUpperCase()) ? "Inter-Country Clearing" : account.is_control_account ? "Control Account" : "Business Account");

      return {
        accountId: account.id,
        accountCode: account.account_number || account.code,
        rawAccountCode: account.code,
        customerId: account.customer_id,
        customerName: account.customer_id ? customerLookup.get(account.customer_id) ?? "-" : "-",
        customerNumber: account.customer_number || `CUST-${account.code}`,
        companyId: account.company_id,
        bankId: account.bank_id,
        accountSerialNumber: Number(account.account_serial_number ?? 0),
        countrySerialNumber: account.country_serial_number ?? "-",
        branchSerialNumber: account.branch_serial_number ?? "-",
        manualReferenceNumber: account.manual_reference_number ?? null,
        branchAccountSequence: Number(account.branch_account_sequence ?? 0),
        serialLevels: buildSerialLevels(account, visibleSerialLevelsFor(session)),
        // Raw stored name; localized as a batch below via the 3-tier resolver so the
        // central system_dictionary tier applies for English selection too.
        accountName: account.name,
        journalCode: linkedLedger?.code ?? account.code,
        ledgerId: linkedLedger?.id ?? null,
        ledgerName: linkedLedger?.name ?? null,
        ledgerStatus: linkedLedger?.is_active === false ? "inactive" : "active",
        ledgerCurrency: linkedLedger?.currency ?? account.currency,
        branchType,
        branchName,
        mainBranchName,
        cityBranchName,
        branchCode,
        creatorName,
        creatorCode,
        createdBy: creatorName,
        countryId: account.country_id,
        countryName: country?.name ?? "-",
        countryCode: country?.iso2 ?? "-",
        stateName: "-",
        stateCode: "-",
        cityId: account.city_branch_id,
        cityName: translatedCityName,
        cityCode: cityBranch?.code ?? "-",
        currency: account.currency,
        accountCategory: resolvedCategory,
        categoryCode: catObj?.code || (rawCat ? String(rawCat) : "-"),
        subType: resolvedSubType,
        isCountryAccount: ALLOWED_COUNTRY_ACCOUNT_CODES.includes((account.code ?? "").toUpperCase()),
        status: account.status,
        createdAt: account.creation_date || account.created_at,
        openingBalance: toNumber(account.opening_balance),
        debitTotal,
        creditTotal,
        // From the lines (opening + Dr − Cr), like the local-pg path; the stored column is not kept up to date.
        currentBalance: allMovements.length ? toNumber(account.opening_balance) + debitTotal - creditTotal : toNumber(account.current_balance),
        linkedLedgerCount: linkedLedger ? 1 : 0,
        journalActivityCount,
        latestJournalNo,
        latestActivityAt,
        companyName: companyVal,
        bankName: bankVal,
        warehouseName: warehouseVal,
        ownerName: ownerVal,
        mobile: mobileVal,
        whatsapp: whatsappVal,
        email: emailVal,
        companyCode: company?.id ? parseIdPrefix(company.id) : "-",
        companyOwner: ownerVal,
        recentActivityLabel: latestAudit?.action ?? latestMovement?.referenceNo ?? null,
        recentActivityAt: latestActivityAt,
        recentMovements: allMovements.map((row) => ({
          source: row.source,
          referenceNo: row.referenceNo,
          entryDate: row.entryDate,
          debit: row.debit,
          credit: row.credit,
          currency: row.currency,
          usdRate: row.usdRate,
          usdAmount: row.usdAmount
        })),
        contacts: contactsList
      };
    });

    // Localize account names through the single 3-tier ERP resolver (record translation →
    // central system_dictionary → honest original) so English selects English wherever an
    // approved/dictionary translation exists, and never machine-guesses a proper name.
    // Account, company and customer names and the phrase dictionary are separate reads, so they are fetched together.
    const localizingAccounts = localizeAccountNames(rows, effectiveQuery.language);

    // Batch 2 — linked Company + Customer/Owner names via the central resolver with
    // phrase-level fallback: approved business terms inside the name (General Traders,
    // Transport Co., …) translate; genuine person/company proper-name words stay original.
    const compTargets = rows.filter((r) => r.companyId).map((r) => ({ id: r.companyId as string, name: r.companyName }));
    const custTargets = rows
      .filter((r) => r.customerId && r.customerName && r.customerName !== "-")
      .map((r) => ({ id: r.customerId as string, customer_name: r.customerName }));
    const [, localizedCompanies, localizedCustomers, tp] = await Promise.all([
      localizingAccounts,
      compTargets.length ? localizeRecordNames(compTargets, "companies", "name", effectiveQuery.language, { phraseFallback: true }) : [],
      custTargets.length ? localizeRecordNames(custTargets, "customers", "customer_name", effectiveQuery.language, { phraseFallback: true }) : [],
      getPhraseTranslator(effectiveQuery.language),
    ]);
    const companyById = new Map(localizedCompanies.map((c) => [c.id, c.name] as const));
    const customerById = new Map(localizedCustomers.map((c) => [c.id, c.customer_name] as const));
    for (const r of rows) {
      const companyName = r.companyId ? companyById.get(r.companyId) : null;
      if (companyName) r.companyName = companyName;
      const customerName = r.customerId ? customerById.get(r.customerId) : null;
      if (customerName) r.customerName = customerName;
    }

    // Batch 3 — Branch / City / Country display labels are composite strings ("Quetta (QTA)",
    // "Pakistan"), not single record fields, so localize them with the phrase translator:
    // approved place/business terms translate, codes and unknown proper words stay as-is.
    // Translate only the human-readable NAME, never a trailing "(CODE)" identifier.
    const tpHead = (v: string) => {
      const s = (v ?? "").toString();
      const i = s.indexOf(" (");
      return i === -1 ? tp(s) : tp(s.slice(0, i)) + s.slice(i);
    };
    for (const r of rows) {
      r.branchName = tpHead(r.branchName);
      r.mainBranchName = tpHead(r.mainBranchName);
      r.cityBranchName = tpHead(r.cityBranchName);
      r.cityName = tp(r.cityName);
      r.countryName = translateCountry(r.countryName, effectiveQuery.language);
    }

    const q = normalizeSearch(effectiveQuery.q ?? "");
    const nameMatchIds = q ? await translationMatchSet("enterprise_accounts", ["name"], effectiveQuery.q ?? "") : null;
    const filtered = q
      ? rows.filter((row) =>
          nameMatchIds?.has(row.accountId) ||
          normalizeSearch(
            [
              row.accountCode,
              row.rawAccountCode,
              row.customerNumber,
              row.countrySerialNumber,
              row.branchSerialNumber,
              row.manualReferenceNumber ?? "",
              row.accountName,
              row.journalCode,
              row.ledgerName,
              row.branchName,
              row.branchCode,
              row.countryName,
              row.countryCode,
              row.cityName,
              row.cityCode,
              row.branchType,
              row.currency,
              row.accountCategory,
              row.subType,
              row.status,
              row.companyName,
              row.companyCode,
              row.companyOwner,
              row.latestJournalNo ?? "",
              row.recentActivityLabel ?? ""
            ]
              .filter(Boolean)
              .join(" ")
          ).includes(q)
        )
      : rows;
    await attachAccountLocationAndDates(filtered as Array<any>);

    const summary = {
      totalAccounts: filtered.length,
      activeAccounts: filtered.filter((row) => row.status === "active").length,
      countryAccounts: filtered.filter((row) => row.isCountryAccount).length,
      branchAccounts: filtered.filter((row) => row.branchType === "Main Branch" || row.branchType === "City Branch").length,
      adminAccounts: filtered.filter((row) => row.branchType === "Super Admin").length,
      totalLedgers: filtered.reduce((sum, row) => sum + row.linkedLedgerCount, 0),
      activeLedgers: filtered.filter((row) => row.ledgerStatus === "active").length,
      openingBalanceTotal: filtered.reduce((sum, row) => sum + row.openingBalance, 0),
      debitTotal: filtered.reduce((sum, row) => sum + row.debitTotal, 0),
      creditTotal: filtered.reduce((sum, row) => sum + row.creditTotal, 0),
      currentBalanceTotal: filtered.reduce((sum, row) => sum + row.currentBalance, 0),
      journalActivityTotal: filtered.reduce((sum, row) => sum + row.journalActivityCount, 0),
      recentUpdates: filtered.filter((row) => row.latestActivityAt && new Date(row.latestActivityAt).getTime() >= Date.now() - 1000 * 60 * 60 * 24 * 7).length
    };

    await attachAccountClass(filtered as any[]);

    return apiOk({
      summary,
      workspace: {
        companyId: profile?.default_company_id ?? null,
        companyName: company?.name || profile?.full_name || "-",
        companyCode: company?.id ? parseIdPrefix(company.id) : "-",
        companyOwner: profile?.full_name ?? "-"
      },
      rows: filtered,
      userScope: {
        isSuperAdmin: Boolean(session.isSuperAdmin),
        roles: session.roles,
        countryIds: session.countryIds,
        countryBranchIds: session.countryBranchIds,
        cityBranchIds: session.cityBranchIds,
        operationalDomains: session.operationalDomains,
        isShippingDomainOnly: isShippingDomainOnly(session),
      },
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return handleApiError(error);
  }
}
