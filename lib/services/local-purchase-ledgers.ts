/** Ledger lookup shared by the first posting and by a correction of a posted Local Purchase. */
export type ResolvedLedger = {
  id: string;
  code: string | null;
  name: string | null;
  account_id: string | null;
  enterprise_account_id: string | null;
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
};

export async function resolveLedger(tx: any, term: unknown): Promise<ResolvedLedger | null> {
  const clean = String(term ?? "").trim();
  if (!clean) return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean);

  if (isUuid) {
    const byId = await tx`
      select id, code, name, account_id, enterprise_account_id, country_id, country_branch_id, city_branch_id
      from ledgers
      where id = ${clean}::uuid
        and deleted_at is null
      limit 1;
    `;
    if (byId[0]) return hydrateLedgerScope(tx, byId[0]);

    // Check both account_id and enterprise_account_id for UUID lookups
    const byAccount = await tx`
      select id, code, name, account_id, enterprise_account_id, country_id, country_branch_id, city_branch_id
      from ledgers
      where (account_id = ${clean}::uuid or enterprise_account_id = ${clean}::uuid)
        and deleted_at is null
      limit 1;
    `;
    if (byAccount[0]) return hydrateLedgerScope(tx, byAccount[0]);

    // UUID matched an enterprise account that exists but has no ledger yet
    const entAccById = await tx`
      select id, code, name from enterprise_accounts
      where id = ${clean}::uuid and deleted_at is null limit 1;
    `;
    if (entAccById[0]) {
      throw new Error(
        `Account "${entAccById[0].name || entAccById[0].code}" (${entAccById[0].code}) has no ledger set up yet. ` +
        `Set up its ledger on the Account Setup screen before transferring this bill.`
      );
    }
  }

  const byCode = await tx`
    select id, code, name, account_id, enterprise_account_id, country_id, country_branch_id, city_branch_id
    from ledgers
    where code = ${clean}
      and deleted_at is null
    limit 1;
  `;
  if (byCode[0]) return hydrateLedgerScope(tx, byCode[0]);

  const accountByCode = await tx`
    select id from accounts
    where code = ${clean}
      and deleted_at is null
    limit 1;
  `;
  if (accountByCode[0]?.id) {
    const byLinkedAccount = await tx`
      select id, code, name, account_id, enterprise_account_id, country_id, country_branch_id, city_branch_id
      from ledgers
      where account_id = ${accountByCode[0].id}::uuid
        and deleted_at is null
      limit 1;
    `;
    if (byLinkedAccount[0]) return hydrateLedgerScope(tx, byLinkedAccount[0]);
  }

  // The current ERP account picker uses enterprise_accounts. Resolve that
  // canonical account to its ledger when the legacy accounts table has no row.
  const enterpriseByCode = await tx`
    select id, code, name
    from enterprise_accounts
    where code = ${clean}
      and deleted_at is null
    limit 1;
  `;
  const enterpriseAccount = enterpriseByCode[0];
  if (enterpriseAccount) {
    const byEnterpriseAccount = await tx`
      select id, code, name, account_id, enterprise_account_id, country_id, country_branch_id, city_branch_id
      from ledgers
      where enterprise_account_id = ${enterpriseAccount.id}::uuid
        and deleted_at is null
      limit 1;
    `;
    if (byEnterpriseAccount[0]) return hydrateLedgerScope(tx, byEnterpriseAccount[0]);
    // Enterprise account found but no ledger linked — actionable error matching Purchase Booking behaviour
    throw new Error(
      `Account "${enterpriseAccount.name || enterpriseAccount.code}" (${enterpriseAccount.code}) has no ledger set up yet. ` +
      `Set up its ledger on the Account Setup screen before transferring this bill.`
    );
  }

  return null;
}

/**
 * Ledgers created by the modern account engine may store only a city-branch
 * reference. Resolve the inherited country/branch here so posting cannot
 * accidentally use a ledger from a different country when the account code is
 * duplicated across scopes.
 */
async function hydrateLedgerScope(tx: any, ledger: ResolvedLedger): Promise<ResolvedLedger> {
  const [scope] = await tx`
    select
      coalesce(l.country_id, city.country_id, branch.country_id) as effective_country_id,
      coalesce(l.country_branch_id, city.country_branch_id) as effective_country_branch_id,
      l.city_branch_id as effective_city_branch_id
    from ledgers l
    left join city_branches city on city.id = l.city_branch_id
    left join country_branches branch on branch.id = l.country_branch_id
    where l.id = ${ledger.id}::uuid
    limit 1;
  `;
  return {
    ...ledger,
    country_id: ledger.country_id || scope?.effective_country_id || null,
    country_branch_id: ledger.country_branch_id || scope?.effective_country_branch_id || null,
    city_branch_id: ledger.city_branch_id || scope?.effective_city_branch_id || null,
  };
}

export function assertLedgerMatchesPurchase(ledger: ResolvedLedger, purchase: any) {
  const mismatches = [
    ["country", ledger.country_id, purchase.country_id],
    ["country branch", ledger.country_branch_id, purchase.country_branch_id],
    ["city branch", ledger.city_branch_id, purchase.city_branch_id],
  ].filter(([, ledgerScope, purchaseScope]) => ledgerScope && ledgerScope !== purchaseScope);

  if (mismatches.length > 0) {
    throw new Error(`Selected ledger is outside the Local Purchase ${mismatches[0][0]} scope.`);
  }
}
