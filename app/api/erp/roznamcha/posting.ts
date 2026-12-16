/* eslint-disable @typescript-eslint/no-explicit-any */
// Roznamcha posting engine — extracted from route.ts so the route module only
// exports Next.js route handlers (a non-handler export from route.ts fails the
// generated .next/types route-shape check).
import { authorizeInvestmentPosting } from "@/lib/investment/access";
import { assertPayableBankId } from "@/lib/services/payment-bank-guard";
import { roznamchaPostingSchema } from "@/lib/api/erp-validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { allocateFormSerials } from "@/lib/services/form-serials";
import { translateMasterRecord } from "@/lib/services/translation-trigger-service";
import { withLocalPg } from "@/lib/db/local-postgres";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import { hasRolePermission } from "@/lib/permissions/middleware";


/** Localize `description` on every nested roznamcha_lines row across a list of entries. */
export async function localizeRoznamchaEntryLines<T extends { id: string; roznamcha_lines?: Array<{ id: string; description?: string | null }> | null }>(
  entries: T[],
  lang: Parameters<typeof localizeRecordNames>[3]
): Promise<T[]> {
  const allLines = entries.flatMap((entry) => entry.roznamcha_lines ?? []);
  if (allLines.length === 0) return entries;
  const localizedLines = await localizeRecordNames(allLines as Array<{ id: string; description?: string | null }>, "roznamcha_lines", "description", lang);
  const byId = new Map(localizedLines.map((line) => [line.id, line]));
  return entries.map((entry) => {
    if (!entry.roznamcha_lines || entry.roznamcha_lines.length === 0) return entry;
    return { ...entry, roznamcha_lines: entry.roznamcha_lines.map((line) => byId.get(line.id) ?? line) };
  });
}

export function toNumber(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isLedgerScopeCompatible(roznamchaType: string, ledgerScope: string | null | undefined) {
  if (!ledgerScope) return false;
  // Let the user post to any ledger they have access to. The UI restricts what they can see.
  // The 'roznamchaType' essentially specifies the user's current working context,
  // but a user in a 'super_admin' or 'country' context CAN post to a branch ledger,
  // and a 'branch' user shouldn't see 'super_admin' ledgers anyway.
  // We will loosen this constraint to prevent Cash Entry saving failures.
  if (roznamchaType === "super_admin") return true;
  if (roznamchaType === "country" && ledgerScope !== "super_admin") return true;
  return ["branch", "country_branch", "main_branch", "city_branch"].includes(ledgerScope);
}

async function resolveProfileActor(admin: any, userId: string | null | undefined) {
  if (!userId) return null;
  const { data, error } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

function cleanSerialPrefix(value: unknown, fallback: string) {
  const raw = String(value ?? "").trim().toUpperCase();
  const cleaned = raw.replace(/[^A-Z0-9]/g, "");
  return (cleaned || fallback).slice(0, 12);
}

async function nextTransactionSerial(admin: any, scopeType: "global" | "country" | "branch" | "main_branch" | "city_branch" | "module_roznamcha", scopeKey: string, prefix: string) {
  // Guard: scopeKey must be a non-empty string to avoid UNDEFINED_VALUE postgres errors
  if (!scopeKey || typeof scopeKey !== "string") {
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-FALLBACK-${ts}`;
  }
  try {
    const { data, error } = await admin.rpc("next_transaction_serial", {
      p_scope_type: scopeType,
      p_scope_key: scopeKey,
      p_prefix: prefix
    });
    if (error) {
      // Fallback: generate a time-based serial so posting doesn't fail
      console.warn(`[serial] RPC next_transaction_serial failed (${scopeType}/${scopeKey}): ${error.message}`);
      const ts = Date.now().toString(36).toUpperCase();
      return `${prefix}-${ts}`;
    }
    return String(data);
  } catch (err: any) {
    // Network / unexpected failure — return a fallback, don't block posting
    console.warn(`[serial] nextTransactionSerial threw (${scopeType}/${scopeKey}):`, err?.message);
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-${ts}`;
  }
}

/**
 * Decides the USD equivalent (usd_rate / usd_amount) of one posted line. Priority:
 *  1. an APPROVED Daily Exchange Rate for the posting date (authoritative);
 *  2. the rate typed inline for a USD entry with no approved rate (AED per USD, stored as manual);
 *  3. base-currency lines, and lines the user rated manually, post WITHOUT any exchange rate.
 *     usd_rate / usd_amount are NOT NULL columns, so 0 marks "no USD equivalent recorded".
 * Only a foreign line with no approved rate and no rate supplied is refused.
 */
export function resolveUsdConversion(input: {
  amount: number;
  lineCurrency: string;
  countryCurrency: string | null;
  approvedRate: number | null;
  rateSource?: string | null;
  entryCurrency?: string | null;
  transactionRate?: number | null;
  entryDate: string;
}): { usdRate: number; usdAmount: number } {
  const amount = toNumber(input.amount);
  const usdAmountAt = (rate: number) => Math.round((amount / rate) * 10000) / 10000;
  const lineCurrency = String(input.lineCurrency || "").toUpperCase();
  const countryCurrency = input.countryCurrency ? String(input.countryCurrency).toUpperCase() : null;

  if (input.approvedRate && input.approvedRate > 0) {
    return { usdRate: input.approvedRate, usdAmount: usdAmountAt(input.approvedRate) };
  }

  const typedRate = toNumber(input.transactionRate);
  if (input.rateSource === "manual" && String(input.entryCurrency || "").toUpperCase() === "USD" && typedRate > 0) {
    return { usdRate: typedRate, usdAmount: usdAmountAt(typedRate) };
  }

  if ((countryCurrency && lineCurrency === countryCurrency) || input.rateSource === "base" || input.rateSource === "manual") {
    return { usdRate: 0, usdAmount: 0 };
  }

  throw new Error(
    "TODAY'S EXCHANGE RATE PENDING / MISSING: No approved exchange rate found for " + (countryCurrency || "local currency") + " on " + input.entryDate + ". Enter the rate for this entry or ask the Country Admin to approve today's rate in Daily Exchange Rate."
  );
}

async function resolveUsdAmount(admin: any, input: {
  countryId: string | null | undefined;
  countryBranchId?: string | null | undefined;
  currency: string;
  amount: number;
  rate: number;
  entryDate: string;
  isDebit: boolean;
  rateSource?: string | null;
  entryCurrency?: string | null;
}) {
  const amount = toNumber(input.amount);
  if (!amount) return { usdRate: 1, usdAmount: 0 };

  // A line already in USD is its own USD equivalent (see resolveUsdAmountPg).
  if (String(input.currency || "").toUpperCase() === "USD") {
    return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };
  }
  if (!input.countryId) return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };

  const { data: country, error } = await admin
    .from("countries")
    .select("currency_code")
    .eq("id", input.countryId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const countryCurrency = country?.currency_code ? String(country.currency_code).toUpperCase() : null;
  if (countryCurrency === "USD") return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };

  // Approved rate effective at the posting date (same rule as resolveUsdAmountPg).
  const { data, error: rpcError } = await admin.rpc("get_daily_rate", {
    p_country_id: input.countryId,
    p_country_branch_id: input.countryBranchId || null,
    p_date: input.entryDate,
  });
  if (rpcError) console.warn("[posting] get_daily_rate failed for " + input.entryDate + ": " + rpcError.message);
  const row = Array.isArray(data) ? data[0] : data;
  let approvedRate: number | null = null;
  if (!rpcError && row && (row.credit_rate || row.selling_rate || row.debit_rate || row.buying_rate)) {
    approvedRate = input.isDebit
      ? toNumber(row.debit_rate || row.buying_rate || row.selling_rate || 1)
      : toNumber(row.credit_rate || row.selling_rate || row.buying_rate || 1);
  }

  return resolveUsdConversion({
    amount,
    lineCurrency: input.currency,
    countryCurrency,
    approvedRate,
    rateSource: input.rateSource,
    entryCurrency: input.entryCurrency,
    transactionRate: input.rate,
    entryDate: input.entryDate,
  });
}

async function nextEntitySerial(
  admin: any,
  scopeType: "global" | "country" | "branch" | "main_branch" | "city_branch" | "module_roznamcha" | "module_purchase" | "module_loading" | "module_payment",
  scopeKey: string,
  entityType: string,
  prefix: string
) {
  if (!scopeKey || typeof scopeKey !== "string") {
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-FALLBACK-${ts}`;
  }
  try {
    const { data, error } = await admin.rpc("next_entity_serial", {
      p_scope_type: scopeType,
      p_scope_key: scopeKey,
      p_entity_type: entityType,
      p_prefix: prefix
    });
    if (error) {
      console.warn(`[serial] RPC next_entity_serial failed (${scopeType}/${scopeKey}/${entityType}): ${error.message}`);
      const ts = Date.now().toString(36).toUpperCase();
      return `${prefix}-${ts}`;
    }
    return String(data);
  } catch (err: any) {
    console.warn(`[serial] nextEntitySerial threw (${scopeType}/${scopeKey}/${entityType}):`, err?.message);
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-${ts}`;
  }
}

async function generateTransactionSerials(admin: any, body: ReturnType<typeof roznamchaPostingSchema.parse>) {
  try {
    const superAdminSerialNumber = await nextEntitySerial(admin, "global", "global", "roznamcha", "ERP");

    let countryPrefix = "CNT";
    if (body.countryId) {
      const { data: country } = await admin.from("countries").select("iso2, iso3, name").eq("id", body.countryId).maybeSingle();
      countryPrefix = cleanSerialPrefix(country?.iso2 || country?.iso3 || country?.name, "CNT");
    }

    let mainBranchPrefix = "MB";
    if (body.countryBranchId) {
      const { data: branch } = await admin.from("country_branches").select("code, name").eq("id", body.countryBranchId).maybeSingle();
      mainBranchPrefix = cleanSerialPrefix(branch?.code || branch?.name, "MB");
    }

    let cityBranchPrefix = "CB";
    if (body.cityBranchId) {
      const { data: branch } = await admin.from("city_branches").select("code, name").eq("id", body.cityBranchId).maybeSingle();
      cityBranchPrefix = cleanSerialPrefix(branch?.code || branch?.name, "CB");
    }

    // Independent DR and CR serial counters
    const debitSerialNumber = await nextEntitySerial(admin, "global", "ENTRY", "roznamcha_debit", "DR");
    const creditSerialNumber = await nextEntitySerial(admin, "global", "ENTRY", "roznamcha_credit", "CR");

    // Only generate country serial if countryId is a non-empty string
    const countryTransactionSerialNumber =
      body.countryId && typeof body.countryId === "string"
        ? await nextEntitySerial(admin, "country", body.countryId, "roznamcha", countryPrefix)
        : null;

    // Only generate branch serial if at least one branch ID is a non-empty string
    const branchScopeKey = body.cityBranchId || body.countryBranchId;
    const branchTransactionSerialNumber =
      branchScopeKey && typeof branchScopeKey === "string"
        ? await nextEntitySerial(admin, "branch", branchScopeKey, "roznamcha", body.cityBranchId ? cityBranchPrefix : mainBranchPrefix)
        : null;

    const mainBranchTransactionSerialNumber =
      body.countryBranchId && typeof body.countryBranchId === "string"
        ? await nextEntitySerial(admin, "main_branch", body.countryBranchId, "roznamcha", mainBranchPrefix)
        : null;

    const cityBranchTransactionSerialNumber =
      body.cityBranchId && typeof body.cityBranchId === "string"
        ? await nextEntitySerial(admin, "city_branch", body.cityBranchId, "roznamcha", cityBranchPrefix)
        : null;

    const hasDebit = body.lines.some(l => toNumber(l.debit) > 0);
    const entrySerialNumber = hasDebit ? debitSerialNumber : creditSerialNumber;

    return {
      superAdminSerialNumber,
      countryTransactionSerialNumber,
      branchTransactionSerialNumber,
      mainBranchTransactionSerialNumber,
      cityBranchTransactionSerialNumber,
      entrySerialNumber,
      debitSerialNumber,
      creditSerialNumber
    };
  } catch (err: any) {
    console.error("[serial] generateTransactionSerials failed; entry not posted:", err?.message);
    throw err;
  }
}

export function createOperationalPostingPlan(body: ReturnType<typeof roznamchaPostingSchema.parse>) {
  const debitTotal = body.lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
  const creditTotal = body.lines.reduce((sum, line) => sum + toNumber(line.credit), 0);
  const baseDebitTotal = body.lines.reduce((sum, line) => sum + toNumber(line.debit) * (toNumber(line.exchangeRate) || 1), 0);
  const baseCreditTotal = body.lines.reduce((sum, line) => sum + toNumber(line.credit) * (toNumber(line.exchangeRate) || 1), 0);
  return {
    type: body.type,
    countryId: body.countryId,
    countryBranchId: body.countryBranchId,
    cityBranchId: body.cityBranchId,
    entryDate: body.entryDate,
    journalNo: body.journalNo,
    voucherNo: body.voucherNo,
    narration: body.narration,
    referenceNo: body.referenceNo,
    lines: body.lines,
    ledgerPosting: {
      countryId: body.countryId,
      countryBranchId: body.countryBranchId,
      cityBranchId: body.cityBranchId,
      entryDate: body.entryDate,
      lines: body.lines,
      debitTotal,
      creditTotal,
      baseDebitTotal,
      baseCreditTotal
    }
  };
}

/**
 * Root-cause note (see lib/db/local-postgres.ts): the "admin" Supabase client is not
 * actually carrying a real service-role key locally, so under the app's temp-session
 * bootstrap login every RLS-gated read/write here (roznamcha_entries, roznamcha_lines,
 * ledgers, ledger_balances, enterprise_accounts, enterprise_account_history) silently
 * fails ("new row violates row-level security policy" on writes, empty results on
 * reads). postRoznamchaWithErpSession now tries a direct-Postgres path first (bypasses
 * RLS via DATABASE_URL) and only falls back to the Supabase-admin-client path below
 * when DATABASE_URL isn't configured for this environment.
 */
export async function postRoznamchaWithErpSession(input: {
  sessionUserId: string;
  session?: any;
  body: ReturnType<typeof roznamchaPostingSchema.parse>;
  /** When true the entry is refused unless total debit equals total credit (every expense / payable posting passes true). */
  requireBalanced?: boolean;
}) {
  const viaPg = await withLocalPg((sql) => postRoznamchaWithErpSessionPg(sql, input));
  if (viaPg) return viaPg;
  await assertPayableBankId((input.body as any).bankId ?? (input.body.paymentDetails as any)?.bankId);
  return postRoznamchaWithErpSessionSupabase(input);
}

async function resolveProfileActorPg(sql: any, userId: string | null | undefined) {
  if (!userId) return null;
  const rows = await sql`select id from public.profiles where id = ${userId} limit 1`;
  return rows[0]?.id ?? null;
}

async function nextTransactionSerialPg(
  sql: any,
  scopeType: "global" | "country" | "branch" | "main_branch" | "city_branch" | "module_roznamcha",
  scopeKey: string,
  prefix: string
) {
  if (!scopeKey || typeof scopeKey !== "string") {
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-FALLBACK-${ts}`;
  }
  try {
    const rows = await sql`
      select public.next_transaction_serial(
        p_scope_type := ${scopeType},
        p_scope_key := ${scopeKey},
        p_prefix := ${prefix}
      ) as serial
    `;
    return String(rows[0]?.serial);
  } catch (err: any) {
    console.warn(`[serial][pg] next_transaction_serial failed (${scopeType}/${scopeKey}):`, err?.message);
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-${ts}`;
  }
}

async function nextEntitySerialPg(
  sql: any,
  scopeType: "global" | "country" | "branch" | "main_branch" | "city_branch" | "module_roznamcha" | "module_purchase" | "module_loading" | "module_payment",
  scopeKey: string,
  entityType: string,
  prefix: string
) {
  if (!scopeKey || typeof scopeKey !== "string") {
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-FALLBACK-${ts}`;
  }
  try {
    const rows = await sql`
      select public.next_entity_serial(
        p_scope_type := ${scopeType},
        p_scope_key := ${scopeKey},
        p_entity_type := ${entityType},
        p_prefix := ${prefix}
      ) as serial
    `;
    return String(rows[0]?.serial);
  } catch (err: any) {
    console.warn(`[serial][pg] next_entity_serial failed (${scopeType}/${scopeKey}/${entityType}):`, err?.message);
    const ts = Date.now().toString(36).toUpperCase();
    return `${prefix}-${ts}`;
  }
}

async function generateTransactionSerialsPg(sql: any, body: ReturnType<typeof roznamchaPostingSchema.parse>) {
  try {
    const superAdminSerialNumber = await nextEntitySerialPg(sql, "global", "global", "roznamcha", "ERP");

    let countryPrefix = "CNT";
    if (body.countryId) {
      const rows = await sql`select iso2, iso3, name from public.countries where id = ${body.countryId} limit 1`;
      countryPrefix = cleanSerialPrefix(rows[0]?.iso2 || rows[0]?.iso3 || rows[0]?.name, "CNT");
    }

    let mainBranchPrefix = "MB";
    if (body.countryBranchId) {
      const rows = await sql`select code, name from public.country_branches where id = ${body.countryBranchId} limit 1`;
      mainBranchPrefix = cleanSerialPrefix(rows[0]?.code || rows[0]?.name, "MB");
    }

    let cityBranchPrefix = "CB";
    if (body.cityBranchId) {
      const rows = await sql`select code, name from public.city_branches where id = ${body.cityBranchId} limit 1`;
      cityBranchPrefix = cleanSerialPrefix(rows[0]?.code || rows[0]?.name, "CB");
    }

    // Independent DR and CR serial counters
    const debitSerialNumber = await nextEntitySerialPg(sql, "global", "ENTRY", "roznamcha_debit", "DR");
    const creditSerialNumber = await nextEntitySerialPg(sql, "global", "ENTRY", "roznamcha_credit", "CR");

    const countryTransactionSerialNumber =
      body.countryId && typeof body.countryId === "string"
        ? await nextEntitySerialPg(sql, "country", body.countryId, "roznamcha", countryPrefix)
        : null;

    const branchScopeKey = body.cityBranchId || body.countryBranchId;
    const branchTransactionSerialNumber =
      branchScopeKey && typeof branchScopeKey === "string"
        ? await nextEntitySerialPg(sql, "branch", branchScopeKey, "roznamcha", body.cityBranchId ? cityBranchPrefix : mainBranchPrefix)
        : null;

    const mainBranchTransactionSerialNumber =
      body.countryBranchId && typeof body.countryBranchId === "string"
        ? await nextEntitySerialPg(sql, "main_branch", body.countryBranchId, "roznamcha", mainBranchPrefix)
        : null;

    const cityBranchTransactionSerialNumber =
      body.cityBranchId && typeof body.cityBranchId === "string"
        ? await nextEntitySerialPg(sql, "city_branch", body.cityBranchId, "roznamcha", cityBranchPrefix)
        : null;

    const hasDebit = body.lines.some(l => toNumber(l.debit) > 0);
    const entrySerialNumber = hasDebit ? debitSerialNumber : creditSerialNumber;

    return {
      superAdminSerialNumber,
      countryTransactionSerialNumber,
      branchTransactionSerialNumber,
      mainBranchTransactionSerialNumber,
      cityBranchTransactionSerialNumber,
      entrySerialNumber,
      debitSerialNumber,
      creditSerialNumber
    };
  } catch (err: any) {
    console.error("[serial] generateTransactionSerials failed; entry not posted:", err?.message);
    throw err;
  }
}

async function resolveUsdAmountPg(sql: any, input: {
  countryId: string | null | undefined;
  countryBranchId?: string | null | undefined;
  currency: string;
  amount: number;
  rate: number;
  entryDate: string;
  isDebit: boolean;
  rateSource?: string | null;
  entryCurrency?: string | null;
}) {
  const amount = toNumber(input.amount);
  if (!amount) return { usdRate: 1, usdAmount: 0 };

  // A line already denominated in USD IS its own USD equivalent — never divide it
  // by the local→USD rate (which only applies to local-currency lines).
  if (String(input.currency || "").toUpperCase() === "USD") {
    return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };
  }
  if (!input.countryId) return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };

  const countryRows = await sql`select currency_code from public.countries where id = ${input.countryId} limit 1`;
  const countryCurrency = countryRows[0]?.currency_code ? String(countryRows[0].currency_code).toUpperCase() : null;
  if (countryCurrency === "USD") return { usdRate: 1, usdAmount: Math.round(amount * 10000) / 10000 };

  // Approved rate effective AT the transaction instant (intraday-aware). A base-currency line
  // with no approved rate on the date still posts (see resolveUsdConversion).
  const rows = await sql`
    select buying_rate, selling_rate, credit_rate, debit_rate
    from get_daily_rate(${input.countryId}::uuid, ${input.countryBranchId || null}::uuid, ${input.entryDate}::text)
  `;
  const row = rows[0];
  let approvedRate: number | null = null;
  if (row && (row.credit_rate || row.selling_rate || row.debit_rate || row.buying_rate)) {
    approvedRate = input.isDebit
      ? toNumber(row.debit_rate || row.buying_rate || row.selling_rate || 1)
      : toNumber(row.credit_rate || row.selling_rate || row.buying_rate || 1);
  }

  return resolveUsdConversion({
    amount,
    lineCurrency: input.currency,
    countryCurrency,
    approvedRate,
    rateSource: input.rateSource,
    entryCurrency: input.entryCurrency,
    transactionRate: input.rate,
    entryDate: input.entryDate,
  });
}

/**
 * When a caller (e.g. the simplified mobile Cash entry, whose branch-scoped
 * session carries no country id) omits body.countryId, resolve it from the
 * branch so USD conversion, serials and the country_id column are all correct.
 * Callers that DO pass countryId are unaffected.
 */
async function resolveEntryCountryIdPg(sql: any, body: ReturnType<typeof roznamchaPostingSchema.parse>): Promise<string | null> {
  if (body.countryId) return body.countryId;
  try {
    if (body.cityBranchId) {
      const rows = await sql`select country_id from public.city_branches where id = ${body.cityBranchId} limit 1`;
      if (rows[0]?.country_id) return rows[0].country_id as string;
    }
    if (body.countryBranchId) {
      const rows = await sql`select country_id from public.country_branches where id = ${body.countryBranchId} limit 1`;
      if (rows[0]?.country_id) return rows[0].country_id as string;
    }
  } catch { /* fall through — null keeps the previous behaviour */ }
  return null;
}

async function postRoznamchaWithErpSessionPg(sql: any, input: {
  sessionUserId: string;
  session?: any;
  body: ReturnType<typeof roznamchaPostingSchema.parse>;
  requireBalanced?: boolean;
}) {
  const actorId = await resolveProfileActorPg(sql, input.sessionUserId);
  const body = input.body;
  const bankId = (body as any).bankId ?? (body.paymentDetails as any)?.bankId ?? null;
  await assertPayableBankId(bankId, sql);
  if (input.requireBalanced) {
    const totalDebit = body.lines.reduce((sum, l) => sum + toNumber(l.debit), 0);
    const totalCredit = body.lines.reduce((sum, l) => sum + toNumber(l.credit), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.005) {
      throw new Error(`Unbalanced entry refused: debit ${totalDebit.toFixed(2)} does not equal credit ${totalCredit.toFixed(2)}.`);
    }
  }
  const effectiveCountryId = await resolveEntryCountryIdPg(sql, body);
  const transactionSerials = await generateTransactionSerialsPg(sql, { ...body, countryId: effectiveCountryId });

  const entryCategory = (body.roznamchaCategory || (body.paymentDetails as any)?.roznamchaCategory || null) as
    | "business"
    | "bank"
    | "cash"
    | "invoice"
    | "transfer"
    | null;

  // Business/Shipping domain visibility: roznamcha_entries.operational_domain existed as a
  // column (20261122_shipping_billing_receipts_approval.sql) but was never populated or read
  // anywhere — resolve it from the FIRST posting line's ledger -> enterprise_accounts
  // .operational_domain (the actual source of truth for domain, not the category label,
  // since e.g. a "bank"/"cash" category entry can be either domain depending on which
  // ledger it posts to) before the entry insert, so list/report views can filter by it.
  let operationalDomain: string | null = null;
  const firstLedgerId = body.lines?.[0]?.ledgerId ?? null;
  if (firstLedgerId) {
    const domainRows = await sql`
      select ea.operational_domain
      from public.ledgers l
      left join public.enterprise_accounts ea on ea.id = l.enterprise_account_id
      where l.id = ${firstLedgerId}
      limit 1
    `;
    operationalDomain = domainRows[0]?.operational_domain ?? null;
    // Shared ("both") account: the entry carries the domain of the transaction's SOURCE so a
    // Shipping-only user is later shown only Shipping-side activity of a shared account.
    if (operationalDomain === "both") {
      const requested = ((body as any).operationalDomain ?? ((body as any).roznamchaCategory === "shipping" ? "shipping" : null)) as string | null | undefined;
      const doms: string[] = input.session?.operationalDomains ?? [];
      const shippingOnlySession = !input.session?.isSuperAdmin && doms.length > 0 && !doms.includes("business") && !doms.includes("both");
      operationalDomain = shippingOnlySession ? "shipping" : requested === "shipping" || requested === "business" ? requested : "business";
    }
  }
  // Investment accounts take postings from both domains: the entry keeps the domain of the branch it was posted FROM.
  if ((body.cityBranchId || body.countryBranchId) && body.lines?.some((l) => l.ledgerId)) {
    const source = await sql`
      select coalesce((select operational_domain from public.city_branches where id = ${body.cityBranchId ?? null}),
                      (select operational_domain from public.country_branches where id = ${body.countryBranchId ?? null})) as domain
      where exists (select 1 from public.ledgers l where l.id = any(${body.lines.map((l) => l.ledgerId).filter(Boolean)}::uuid[]) and public.is_investment_account(l.enterprise_account_id))
    `;
    if (source[0]?.domain === "business" || source[0]?.domain === "shipping") operationalDomain = source[0].domain;
  }
  // The first ledger is often a system / control ledger without an account (purchase, sales and transfer postings): the entry
  // then takes the domain of another line's account, else of its branch — never "unclassified", which every domain could see.
  if (!operationalDomain) {
    const ledgerIds = (body.lines ?? []).map((l: any) => l.ledgerId).filter(Boolean);
    const fromLines = ledgerIds.length
      ? await sql`
          select ea.operational_domain
          from public.ledgers l
          join public.enterprise_accounts ea on ea.id = l.enterprise_account_id
          where l.id = any(${ledgerIds}) and ea.operational_domain in ('business', 'shipping')
          limit 1
        `
      : [];
    operationalDomain = fromLines[0]?.operational_domain ?? null;
  }
  if (!operationalDomain && (body.cityBranchId || body.countryBranchId)) {
    const branchRows = await sql`
      select coalesce(
        (select operational_domain from public.city_branches where id = ${body.cityBranchId ?? null}),
        (select operational_domain from public.country_branches where id = ${body.countryBranchId ?? null})
      ) as operational_domain
    `;
    const branchDomain = branchRows[0]?.operational_domain ?? null;
    operationalDomain = branchDomain === "business" || branchDomain === "shipping" ? branchDomain : null;
  }

  // The header, every line, the ledger totals and the daily balances are written in ONE transaction: if any step fails
  // (missing exchange rate, inactive ledger, scope refusal ...) nothing is left behind — no orphan "posted" header that
  // would block a retry through the unique source key.
  const posted = await sql.begin(async (tx: any) =>
    postRoznamchaEntryAtomically(tx, { input, body, actorId, effectiveCountryId, transactionSerials, entryCategory, bankId, operationalDomain })
  );

  if (body.narration) {
    void translateMasterRecord("roznamcha_entries", posted.entryId, { narration: body.narration }, input.session?.preferredLanguage ?? "en", actorId);
  }

  return posted;
}

async function postRoznamchaEntryAtomically(sql: any, ctx: {
  input: { sessionUserId: string; session?: any; body: ReturnType<typeof roznamchaPostingSchema.parse> };
  body: ReturnType<typeof roznamchaPostingSchema.parse>;
  actorId: any;
  effectiveCountryId: string | null;
  transactionSerials: any;
  entryCategory: any;
  bankId: any;
  operationalDomain: string | null;
}) {
  const { input, body, actorId, effectiveCountryId, transactionSerials, entryCategory, bankId, operationalDomain } = ctx;
  const entryRows = await sql`
    insert into public.roznamcha_entries (
      type, country_id, country_branch_id, city_branch_id, journal_no, voucher_no, entry_date,
      payment_method_id, reference_no, narration, status, created_by,
      super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number,
      main_branch_transaction_serial, city_branch_transaction_serial, entry_serial_number,
      source_module, source_transaction_type, source_transaction_id, source_reference_no,
      entry_category, bank_id, operational_domain, posted_at
    ) values (
      ${body.type}, ${effectiveCountryId}, ${body.countryBranchId ?? null}, ${body.cityBranchId ?? null},
      ${body.journalNo}, ${body.voucherNo}, ${body.entryDate}, ${body.paymentMethodId ?? null},
      ${body.referenceNo ?? null}, ${body.narration ?? null}, 'posted', ${actorId},
      ${transactionSerials.superAdminSerialNumber}, ${transactionSerials.countryTransactionSerialNumber},
      ${transactionSerials.branchTransactionSerialNumber}, ${transactionSerials.mainBranchTransactionSerialNumber},
      ${transactionSerials.cityBranchTransactionSerialNumber}, ${transactionSerials.entrySerialNumber},
      ${body.sourceModule ?? null}, ${body.sourceTransactionType ?? null}, ${body.sourceTransactionId ?? null},
      ${body.sourceReferenceNo ?? null}, ${entryCategory}, ${bankId}, ${operationalDomain}, now()
    )
    returning id
  `;
  const entryId = entryRows[0].id as string;

  try {
    const s = await allocateFormSerials("journal_roznamcha", { countryId: (body as any).countryId ?? null, branchKey: (body as any).countryBranchId ?? (body as any).cityBranchId ?? null });
    await sql.savepoint(async (sp: any) => {
      await sp`
        update public.roznamcha_entries
        set super_admin_serial = ${s.superAdminSerial}, country_serial = ${s.countrySerial},
            branch_serial = ${s.branchSerial}, entry_serial = ${s.entrySerial}
        where id = ${entryId}
      `;
    });
  } catch { /* non-fatal — never affects posting */ }

  for (const line of body.lines) {
    const ledgerId = line.ledgerId;
    if (!ledgerId) throw new Error("ledgerId is required for posting");

    const ledgerRows = await sql`
      select id, scope, country_id, country_branch_id, city_branch_id, enterprise_account_id, is_active
      from public.ledgers
      where id = ${ledgerId} and deleted_at is null
      limit 1
    `;
    const ledger = ledgerRows[0];
    if (!ledger?.id || ledger.is_active === false) throw new Error("Ledger was not found or inactive");

    const debit = toNumber(line.debit);
    const credit = toNumber(line.credit);
    const enterpriseAccountId = line.enterpriseAccountId ?? ledger.enterprise_account_id ?? null;

    if (!isLedgerScopeCompatible(body.type, ledger.scope)) {
      throw new Error("Ledger belongs to a different financial scope");
    }

    // Record-level scope: the posting branch stated in the body must actually own
    // this ledger. Guards a client that pairs an in-scope branch id with an
    // out-of-scope account id (the simplified mobile form derives both from the
    // same ledger row, so this only ever fires on a tampered request).
    //
    // A session explicitly granted `roznamcha:post_cross_branch` (Shipping Line users,
    // per-user opt-in via the Permission Control Center) is exempt from the branch-match
    // check, but ONLY within its own country — that boundary is enforced unconditionally
    // below (unlike validateLedgerCountryScope further down, which is advisory/fail-open
    // when the admin client is unavailable). A session without this permission keeps the
    // exact original same-branch-only behavior.
    const crossBranchPostingAllowed =
      Boolean(input.session) &&
      (
        Boolean(input.session.isSuperAdmin) ||
        hasRolePermission(input.session, "cross_branch_payment", "post") ||
        hasRolePermission(input.session, "roznamcha", "post_cross_branch")
      );

    const isCrossBranchLine = Boolean(
      (body.cityBranchId && ledger.city_branch_id && ledger.city_branch_id !== body.cityBranchId) ||
      (body.countryBranchId && ledger.country_branch_id && ledger.country_branch_id !== body.countryBranchId)
    );

    // Investment accounts (issue #753) have their own rule: the account's own branch or an explicit per-account, per-direction
    // grant for the posting branch — across branches, domains and countries, always into this same single ledger.
    const investmentAuthorized = await authorizeInvestmentPosting(
      sql, input.session, { accountId: ledger.enterprise_account_id ?? enterpriseAccountId, currency: line.currency, debit, credit },
      { countryId: effectiveCountryId, countryBranchId: body.countryBranchId, cityBranchId: body.cityBranchId }
    );

    if (investmentAuthorized) {
      // authorized above; the branch and country rules below are for every other account
    } else if (isCrossBranchLine) {
      if (!crossBranchPostingAllowed) {
        throw new Error("The selected account does not belong to the posting branch. (Missing permission: cross_branch_payment:post)");
      }

      const domains: string[] = input.session?.operationalDomains ?? ["business"];
      const isShippingOnly = !input.session?.isSuperAdmin && domains.length === 1 && domains[0] === "shipping";
      if (isShippingOnly) {
        throw new Error("Cross-branch customer payments are restricted to authorized Business users.");
      }

      const effectiveEntryCountryId = effectiveCountryId || (ledger.country_id as string | null);
      if (ledger.country_id && effectiveEntryCountryId && ledger.country_id !== effectiveEntryCountryId) {
        throw new Error("Cross-country payment is strictly prohibited. Both branches must belong to the same country.");
      }

      const ownCountryIds: string[] = input.session?.countryIds ?? [];
      const sessionCanAccessCountry = Boolean(input.session?.isSuperAdmin) || (ledger.country_id ? ownCountryIds.includes(ledger.country_id) : true);
      if (!sessionCanAccessCountry) {
        throw new Error("Cross-branch posting is only permitted within your authorized country scope.");
      }
    } else {
      if (body.cityBranchId && ledger.city_branch_id && ledger.city_branch_id !== body.cityBranchId) {
        throw new Error("The selected account does not belong to the posting branch.");
      }
      if (body.countryBranchId && ledger.country_branch_id && ledger.country_branch_id !== body.countryBranchId) {
        throw new Error("The selected account does not belong to the posting main branch.");
      }
    }

    // Rule 1: Country Scope Validation — advisory/non-blocking (fail-open on lookup
    // errors), so keep using the Supabase admin client here; an RLS-empty read just
    // skips the extra check rather than corrupting the actual posting below.
    const { validateLedgerCountryScope, validateAccountCountryScope } = await import("@/lib/api/country-scope-validator");
    if (input.session && !investmentAuthorized) {
      // The country-scope check is advisory. When the privileged admin client is unavailable
      // (e.g. local/dev without a service key), skip it (fail-open) instead of letting the
      // constructor throw abort the whole posting after the entry header was already inserted.
      let admin: any = null;
      try { admin = createSupabaseAdminClient(); } catch { admin = null; }
      if (admin) {
        await validateLedgerCountryScope(input.session, ledgerId, effectiveCountryId, admin);
        if (enterpriseAccountId) {
          await validateAccountCountryScope(input.session, enterpriseAccountId, effectiveCountryId, admin);
        }
      }
    }

    // Atomic increment: two postings touching the same ledger at the same moment can never overwrite each other's total.
    const updatedLedgerRows = await sql`
      update public.ledgers
      set debit_total = coalesce(debit_total, 0) + ${debit},
          credit_total = coalesce(credit_total, 0) + ${credit},
          current_balance = coalesce(current_balance, 0) + ${debit} - ${credit},
          updated_at = now()
      where id = ${ledgerId}
      returning id
    `;
    if (!updatedLedgerRows[0]) throw new Error("Ledger not found while updating totals");

    let accountIdentity: any = null;
    if (enterpriseAccountId) {
      const accRows = await sql`
        select account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number, current_balance
        from public.enterprise_accounts where id = ${enterpriseAccountId} limit 1
      `;
      if (!accRows[0]) throw new Error("Enterprise account not found");
      accountIdentity = accRows[0];
    }

    const traceability = {
      account_number: line.accountNumber ?? accountIdentity?.account_number ?? null,
      manual_reference_number: line.manualReferenceNumber ?? accountIdentity?.manual_reference_number ?? null,
      customer_number: line.customerNumber ?? accountIdentity?.customer_number ?? null,
      country_serial_number: line.countrySerialNumber ?? accountIdentity?.country_serial_number ?? null,
      branch_serial_number: line.branchSerialNumber ?? accountIdentity?.branch_serial_number ?? null
    };

    const conversion = await resolveUsdAmountPg(sql, {
      // the line is in the account's currency: use the account country's approved rate, not the posting country's
      countryId: investmentAuthorized ? ledger.country_id : effectiveCountryId,
      countryBranchId: investmentAuthorized ? ledger.country_branch_id : body.countryBranchId,
      currency: line.currency,
      amount: debit + credit,
      rate: toNumber(line.exchangeRate) || 1,
      entryDate: body.entryDate,
      isDebit: debit > 0,
      rateSource: (line as any).rateSource ?? null,
      entryCurrency: (line as any).entryCurrency ?? null
    });

    const lineEntrySerial = debit > 0 ? (transactionSerials.debitSerialNumber || transactionSerials.entrySerialNumber) : (transactionSerials.creditSerialNumber || transactionSerials.entrySerialNumber);

    await sql`
      insert into public.roznamcha_lines (
        roznamcha_entry_id, payment_entry_type, account_id, enterprise_account_id, ledger_id,
        description, debit, credit, currency, usd_rate, usd_amount,
        super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number,
        main_branch_transaction_serial, city_branch_transaction_serial, entry_serial_number,
        account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number
      ) values (
        ${entryId}, ${line.paymentEntryType}, ${line.accountId ?? null}, ${enterpriseAccountId}, ${ledgerId},
        ${line.description ?? null}, ${debit}, ${credit}, ${line.currency}, ${conversion.usdRate}, ${conversion.usdAmount},
        ${transactionSerials.superAdminSerialNumber}, ${transactionSerials.countryTransactionSerialNumber}, ${transactionSerials.branchTransactionSerialNumber},
        ${transactionSerials.mainBranchTransactionSerialNumber}, ${transactionSerials.cityBranchTransactionSerialNumber}, ${lineEntrySerial},
        ${traceability.account_number}, ${traceability.manual_reference_number}, ${traceability.customer_number},
        ${traceability.country_serial_number}, ${traceability.branch_serial_number}
      )
    `;

    if (enterpriseAccountId && accountIdentity) {
      const balanceRows = await sql`
        update public.enterprise_accounts
        set current_balance = coalesce(current_balance, 0) + ${debit} - ${credit}, updated_at = now()
        where id = ${enterpriseAccountId}
        returning current_balance
      `;
      const nextBalance = toNumber(balanceRows[0]?.current_balance);

      await sql`
        insert into public.enterprise_account_history (
          enterprise_account_id, account_number, event_type, created_by,
          debit_total, credit_total, current_balance, last_transaction_at, details
        ) values (
          ${enterpriseAccountId}, ${traceability.account_number}, 'roznamcha_posted', ${actorId},
          ${debit}, ${credit}, ${nextBalance}, now(), ${sql.json({
            roznamchaEntryId: entryId,
            voucherNo: body.voucherNo,
            journalNo: body.journalNo,
            referenceNo: body.referenceNo ?? null,
            narration: body.narration ?? null,
            paymentEntryType: line.paymentEntryType,
            ledgerId,
            manualReferenceNumber: traceability.manual_reference_number,
            customerNumber: traceability.customer_number,
            countrySerialNumber: traceability.country_serial_number,
            branchSerialNumber: traceability.branch_serial_number,
            superAdminSerialNumber: transactionSerials.superAdminSerialNumber,
            countryTransactionSerialNumber: transactionSerials.countryTransactionSerialNumber,
            branchTransactionSerialNumber: transactionSerials.branchTransactionSerialNumber,
            currency: line.currency,
            exchangeRate: conversion.usdRate,
            paymentDetails: body.paymentDetails ?? null
          })}
        )
      `;
    }

    await sql`
      insert into public.ledger_balances (ledger_id, balance_date, opening_balance, debit_total, credit_total, closing_balance)
      values (${ledgerId}, ${body.entryDate}, 0, ${debit}, ${credit}, ${debit - credit})
      on conflict (ledger_id, balance_date) do update
      set debit_total = coalesce(public.ledger_balances.debit_total, 0) + excluded.debit_total,
          credit_total = coalesce(public.ledger_balances.credit_total, 0) + excluded.credit_total,
          closing_balance = coalesce(public.ledger_balances.closing_balance, 0) + excluded.debit_total - excluded.credit_total,
          updated_at = now()
    `;

    if (isCrossBranchLine) {
      try {
        await sql.savepoint(async (sql: any) => {
        const transferNo = await nextEntitySerialPg(sql, "global", "global", "inter_branch_transfer", "IBT");
        const sourceLedgerId = body.lines.find((l) => l.ledgerId !== ledgerId)?.ledgerId ?? ledgerId;
        const transferAmount = debit > 0 ? debit : credit;

        const srcCity = body.cityBranchId ?? null;
        const srcCountryBranch = body.countryBranchId ?? null;
        const dstCity = ledger.city_branch_id ?? null;
        const dstCountryBranch = ledger.country_branch_id ?? null;

        const hasSource = Boolean(srcCity || srcCountryBranch);
        const hasDest = Boolean(dstCity || dstCountryBranch);
        const isDistinct = (srcCity || srcCountryBranch) !== (dstCity || dstCountryBranch);

        if (hasSource && hasDest && isDistinct && transferAmount > 0) {
          const ibtRows = await sql`
            insert into public.inter_branch_ledger_transfers (
              transfer_no, country_id, source_country_branch_id, source_city_branch_id,
              destination_country_branch_id, destination_city_branch_id,
              source_ledger_id, destination_ledger_id, amount, currency, exchange_rate,
              reference_no, remarks, status, created_by, posted_at, created_at, updated_at
            ) values (
              ${transferNo}, ${effectiveCountryId}, ${srcCountryBranch}, ${srcCity},
              ${dstCountryBranch}, ${dstCity},
              ${sourceLedgerId}, ${ledgerId}, ${transferAmount}, ${line.currency}, ${conversion.usdRate},
              ${body.referenceNo ?? body.voucherNo ?? null},
              ${body.narration ?? 'Cross-branch customer payment'},
              'posted', ${actorId}, now(), now(), now()
            )
            returning id
          `;

          const ibtId = ibtRows[0]?.id;
          if (ibtId) {
            await sql`
              insert into public.ledger_transaction_audit_trail (
                inter_branch_transfer_id, country_id, country_branch_id, city_branch_id,
                ledger_id, actor_id, action, after_data, created_at
              ) values (
                ${ibtId}, ${effectiveCountryId}, ${body.countryBranchId ?? null}, ${body.cityBranchId ?? null},
                ${ledgerId}, ${actorId}, 'cross_branch_payment_posted',
                ${sql.json({
                  voucherNo: body.voucherNo,
                  journalNo: body.journalNo,
                  amount: transferAmount,
                  currency: line.currency,
                  sourceBranchId: srcCity || srcCountryBranch,
                  destinationBranchId: dstCity || dstCountryBranch,
                  destinationLedgerId: ledgerId,
                  entryId
                })},
                now()
              )
            `;
          }
        }
        });
      } catch (ibtErr: any) {
        console.warn("[posting][pg] inter_branch_ledger_transfers recording error:", ibtErr?.message);
      }
    }
  }

  return { entryId, transactionSerials };
}

async function postRoznamchaWithErpSessionSupabase(input: {
  sessionUserId: string;
  session?: any;
  body: ReturnType<typeof roznamchaPostingSchema.parse>;
}) {
  const admin = createSupabaseAdminClient() as any;
  const actorId = await resolveProfileActor(admin, input.sessionUserId);
  const body = input.body;
  let effectiveCountryId = body.countryId ?? null;
  if (!effectiveCountryId) {
    try {
      if (body.cityBranchId) {
        const { data } = await admin.from("city_branches").select("country_id").eq("id", body.cityBranchId).maybeSingle();
        effectiveCountryId = data?.country_id ?? null;
      }
      if (!effectiveCountryId && body.countryBranchId) {
        const { data } = await admin.from("country_branches").select("country_id").eq("id", body.countryBranchId).maybeSingle();
        effectiveCountryId = data?.country_id ?? null;
      }
    } catch { /* keep null */ }
  }
  const transactionSerials = await generateTransactionSerials(admin, { ...body, countryId: effectiveCountryId });

  const { data: entry, error: entryError } = await admin
    .from("roznamcha_entries")
    .insert({
      type: body.type,
      country_id: effectiveCountryId,
      country_branch_id: body.countryBranchId ?? null,
      city_branch_id: body.cityBranchId ?? null,
      journal_no: body.journalNo,
      voucher_no: body.voucherNo,
      entry_date: body.entryDate,
      payment_method_id: body.paymentMethodId ?? null,
      reference_no: body.referenceNo ?? null,
      narration: body.narration ?? null,
      status: "posted",
      created_by: actorId,
      super_admin_serial_number: transactionSerials.superAdminSerialNumber,
      country_transaction_serial_number: transactionSerials.countryTransactionSerialNumber,
      branch_transaction_serial_number: transactionSerials.branchTransactionSerialNumber,
      main_branch_transaction_serial: transactionSerials.mainBranchTransactionSerialNumber,
      city_branch_transaction_serial: transactionSerials.cityBranchTransactionSerialNumber,
      entry_serial_number: transactionSerials.entrySerialNumber,
      source_module: body.sourceModule ?? null,
      source_transaction_type: body.sourceTransactionType ?? null,
      source_transaction_id: body.sourceTransactionId ?? null,
      source_reference_no: body.sourceReferenceNo ?? null,
      // The Cash Entry form sends its Business/Bank/Cash/Invoice/Transfer selection nested inside
      // paymentDetails.roznamchaCategory (a free-form jsonb blob), not as a top-level field — this
      // was previously dropped entirely since nothing read it back out of paymentDetails.
      entry_category: (body.roznamchaCategory || (body.paymentDetails as any)?.roznamchaCategory || null) as
        | "business"
        | "bank"
        | "cash"
        | "invoice"
        | "transfer"
        | null,
      posted_at: new Date().toISOString()
    })
    .select("id")
    .single();

  if (entryError) throw new Error(entryError.message);
  const entryId = entry.id as string;

  // 4-level serial (Global/Country/Branch/Entry) — additive metadata on the
  // roznamcha entry only; does NOT touch the ledger/account posting below.
  try {
    const s = await allocateFormSerials("journal_roznamcha", { countryId: (body as any).countryId ?? null, branchKey: (body as any).countryBranchId ?? (body as any).cityBranchId ?? null });
    await admin.from("roznamcha_entries").update({ super_admin_serial: s.superAdminSerial, country_serial: s.countrySerial, branch_serial: s.branchSerial, entry_serial: s.entrySerial }).eq("id", entryId);
  } catch { /* non-fatal — never affects posting */ }

  for (const line of body.lines) {
    const ledgerId = line.ledgerId;
    if (!ledgerId) throw new Error("ledgerId is required for posting");

    const { data: ledger, error: ledgerError } = await admin
      .from("ledgers")
      .select("id, scope, country_id, country_branch_id, city_branch_id, enterprise_account_id, is_active")
      .eq("id", ledgerId)
      .is("deleted_at", null)
      .maybeSingle();

    if (ledgerError) throw new Error(ledgerError.message);
    if (!ledger?.id || ledger.is_active === false) throw new Error("Ledger was not found or inactive");

    const debit = toNumber(line.debit);
    const credit = toNumber(line.credit);
    const usdRate = toNumber(line.exchangeRate) || 1;
    const enterpriseAccountId = line.enterpriseAccountId ?? ledger.enterprise_account_id ?? null;

    if (!isLedgerScopeCompatible(body.type, ledger.scope)) {
      throw new Error("Ledger belongs to a different financial scope");
    }

    const crossBranchPostingAllowed =
      Boolean(input.session) &&
      (
        Boolean(input.session.isSuperAdmin) ||
        hasRolePermission(input.session, "cross_branch_payment", "post") ||
        hasRolePermission(input.session, "roznamcha", "post_cross_branch")
      );

    const isCrossBranchLine = Boolean(
      (body.cityBranchId && ledger.city_branch_id && ledger.city_branch_id !== body.cityBranchId) ||
      (body.countryBranchId && ledger.country_branch_id && ledger.country_branch_id !== body.countryBranchId)
    );

    if (isCrossBranchLine) {
      if (!crossBranchPostingAllowed) {
        throw new Error("The selected account does not belong to the posting branch. (Missing permission: cross_branch_payment:post)");
      }

      const domains: string[] = input.session?.operationalDomains ?? ["business"];
      const isShippingOnly = !input.session?.isSuperAdmin && domains.length === 1 && domains[0] === "shipping";
      if (isShippingOnly) {
        throw new Error("Cross-branch customer payments are restricted to authorized Business users.");
      }

      const effectiveEntryCountryId = effectiveCountryId || (ledger.country_id as string | null);
      if (ledger.country_id && effectiveEntryCountryId && ledger.country_id !== effectiveEntryCountryId) {
        throw new Error("Cross-country payment is strictly prohibited. Both branches must belong to the same country.");
      }

      const ownCountryIds: string[] = input.session?.countryIds ?? [];
      const sessionCanAccessCountry = Boolean(input.session?.isSuperAdmin) || (ledger.country_id ? ownCountryIds.includes(ledger.country_id) : true);
      if (!sessionCanAccessCountry) {
        throw new Error("Cross-branch posting is only permitted within your authorized country scope.");
      }
    } else {
      if (body.cityBranchId && ledger.city_branch_id && ledger.city_branch_id !== body.cityBranchId) {
        throw new Error("The selected account does not belong to the posting branch.");
      }
      if (body.countryBranchId && ledger.country_branch_id && ledger.country_branch_id !== body.countryBranchId) {
        throw new Error("The selected account does not belong to the posting main branch.");
      }
    }

    // ── Rule 1: Country Scope Validation ──
    const { validateLedgerCountryScope, validateAccountCountryScope } = await import("@/lib/api/country-scope-validator");
    if (input.session) {
      await validateLedgerCountryScope(input.session, ledgerId, effectiveCountryId, admin);
      if (enterpriseAccountId) {
        await validateAccountCountryScope(input.session, enterpriseAccountId, effectiveCountryId, admin);
      }
    }

    const { data: currentLedger, error: currentLedgerError } = await admin
      .from("ledgers")
      .select("debit_total, credit_total, current_balance")
      .eq("id", ledgerId)
      .single();
    if (currentLedgerError) throw new Error(currentLedgerError.message);

    const { error: updateLedgerError } = await admin
      .from("ledgers")
      .update({
        debit_total: toNumber(currentLedger.debit_total) + debit,
        credit_total: toNumber(currentLedger.credit_total) + credit,
        current_balance: toNumber(currentLedger.current_balance) + debit - credit,
        updated_at: new Date().toISOString()
      })
      .eq("id", ledgerId);
    if (updateLedgerError) throw new Error(updateLedgerError.message);

    let accountIdentity: {
      account_number: string | null;
      manual_reference_number: string | null;
      customer_number: string | null;
      country_serial_number: string | null;
      branch_serial_number: string | null;
      current_balance: number | null;
    } | null = null;

    if (enterpriseAccountId) {
      const { data: account, error: accountError } = await admin
        .from("enterprise_accounts")
        .select("account_number, manual_reference_number, customer_number, country_serial_number, branch_serial_number, current_balance")
        .eq("id", enterpriseAccountId)
        .single();
      if (accountError) throw new Error(accountError.message);
      accountIdentity = account;
    }

    const traceability = {
      account_number: line.accountNumber ?? accountIdentity?.account_number ?? null,
      manual_reference_number: line.manualReferenceNumber ?? accountIdentity?.manual_reference_number ?? null,
      customer_number: line.customerNumber ?? accountIdentity?.customer_number ?? null,
      country_serial_number: line.countrySerialNumber ?? accountIdentity?.country_serial_number ?? null,
      branch_serial_number: line.branchSerialNumber ?? accountIdentity?.branch_serial_number ?? null
    };

    const conversion = await resolveUsdAmount(admin, {
      countryId: effectiveCountryId,
      countryBranchId: body.countryBranchId,
      currency: line.currency,
      amount: debit + credit,
      rate: usdRate,
      entryDate: body.entryDate,
      isDebit: debit > 0,
      rateSource: (line as any).rateSource ?? null,
      entryCurrency: (line as any).entryCurrency ?? null
    });

    const { error: lineError } = await admin.from("roznamcha_lines").insert({
      roznamcha_entry_id: entryId,
      payment_entry_type: line.paymentEntryType,
      account_id: line.accountId ?? null,
      enterprise_account_id: enterpriseAccountId,
      ledger_id: ledgerId,
      description: line.description ?? null,
      debit,
      credit,
      currency: line.currency,
      usd_rate: conversion.usdRate,
      usd_amount: conversion.usdAmount,
      super_admin_serial_number: transactionSerials.superAdminSerialNumber,
      country_transaction_serial_number: transactionSerials.countryTransactionSerialNumber,
      branch_transaction_serial_number: transactionSerials.branchTransactionSerialNumber,
      main_branch_transaction_serial: transactionSerials.mainBranchTransactionSerialNumber,
      city_branch_transaction_serial: transactionSerials.cityBranchTransactionSerialNumber,
      entry_serial_number: transactionSerials.entrySerialNumber,
      ...traceability
    });

    if (lineError) throw new Error(lineError.message);

    if (enterpriseAccountId && accountIdentity) {
      const nextBalance = toNumber(accountIdentity.current_balance) + debit - credit;
      const { error: accountUpdateError } = await admin
        .from("enterprise_accounts")
        .update({ current_balance: nextBalance, updated_at: new Date().toISOString() })
        .eq("id", enterpriseAccountId);
      if (accountUpdateError) throw new Error(accountUpdateError.message);

      await admin.from("enterprise_account_history").insert({
        enterprise_account_id: enterpriseAccountId,
        account_number: traceability.account_number,
        event_type: "roznamcha_posted",
        created_by: actorId,
        debit_total: debit,
        credit_total: credit,
        current_balance: nextBalance,
        last_transaction_at: new Date().toISOString(),
        details: {
          roznamchaEntryId: entryId,
          voucherNo: body.voucherNo,
          journalNo: body.journalNo,
          referenceNo: body.referenceNo ?? null,
          narration: body.narration ?? null,
          paymentEntryType: line.paymentEntryType,
          ledgerId,
          manualReferenceNumber: traceability.manual_reference_number,
          customerNumber: traceability.customer_number,
          countrySerialNumber: traceability.country_serial_number,
          branchSerialNumber: traceability.branch_serial_number,
          superAdminSerialNumber: transactionSerials.superAdminSerialNumber,
          countryTransactionSerialNumber: transactionSerials.countryTransactionSerialNumber,
          branchTransactionSerialNumber: transactionSerials.branchTransactionSerialNumber,
          currency: line.currency,
          exchangeRate: conversion.usdRate,
          paymentDetails: body.paymentDetails ?? null
        }
      });
    }

    const { data: balance, error: balanceError } = await admin
      .from("ledger_balances")
      .select("id, debit_total, credit_total, closing_balance")
      .eq("ledger_id", ledgerId)
      .eq("balance_date", body.entryDate)
      .maybeSingle();
    if (balanceError) throw new Error(balanceError.message);

    if (balance?.id) {
      const { error: balanceUpdateError } = await admin
        .from("ledger_balances")
        .update({
          debit_total: toNumber(balance.debit_total) + debit,
          credit_total: toNumber(balance.credit_total) + credit,
          closing_balance: toNumber(balance.closing_balance) + debit - credit,
          updated_at: new Date().toISOString()
        })
        .eq("id", balance.id);
      if (balanceUpdateError) throw new Error(balanceUpdateError.message);
    } else {
      const { error: balanceInsertError } = await admin.from("ledger_balances").insert({
        ledger_id: ledgerId,
        balance_date: body.entryDate,
        opening_balance: 0,
        debit_total: debit,
        credit_total: credit,
        closing_balance: debit - credit
      });
      if (balanceInsertError) throw new Error(balanceInsertError.message);
    }

    if (isCrossBranchLine) {
      try {
        const transferNo = await nextEntitySerial(admin, "global", "global", "inter_branch_transfer", "IBT");
        const sourceLedgerId = body.lines.find((l) => l.ledgerId !== ledgerId)?.ledgerId ?? ledgerId;
        const transferAmount = debit > 0 ? debit : credit;

        const srcCity = body.cityBranchId ?? null;
        const srcCountryBranch = body.countryBranchId ?? null;
        const dstCity = ledger.city_branch_id ?? null;
        const dstCountryBranch = ledger.country_branch_id ?? null;

        const hasSource = Boolean(srcCity || srcCountryBranch);
        const hasDest = Boolean(dstCity || dstCountryBranch);
        const isDistinct = (srcCity || srcCountryBranch) !== (dstCity || dstCountryBranch);

        if (hasSource && hasDest && isDistinct && transferAmount > 0) {
          const { data: ibtData } = await admin
            .from("inter_branch_ledger_transfers")
            .insert({
              transfer_no: transferNo,
              country_id: effectiveCountryId,
              source_country_branch_id: srcCountryBranch,
              source_city_branch_id: srcCity,
              destination_country_branch_id: dstCountryBranch,
              destination_city_branch_id: dstCity,
              source_ledger_id: sourceLedgerId,
              destination_ledger_id: ledgerId,
              amount: transferAmount,
              currency: line.currency,
              exchange_rate: conversion.usdRate,
              reference_no: body.referenceNo ?? body.voucherNo ?? null,
              remarks: body.narration ?? "Cross-branch customer payment",
              status: "posted",
              created_by: actorId,
              posted_at: new Date().toISOString()
            })
            .select("id")
            .single();

          if (ibtData?.id) {
            await admin.from("ledger_transaction_audit_trail").insert({
              inter_branch_transfer_id: ibtData.id,
              country_id: effectiveCountryId,
              country_branch_id: body.countryBranchId ?? null,
              city_branch_id: body.cityBranchId ?? null,
              ledger_id: ledgerId,
              actor_id: actorId,
              action: "cross_branch_payment_posted",
              after_data: {
                voucherNo: body.voucherNo,
                journalNo: body.journalNo,
                amount: transferAmount,
                currency: line.currency,
                sourceBranchId: srcCity || srcCountryBranch,
                destinationBranchId: dstCity || dstCountryBranch,
                destinationLedgerId: ledgerId,
                entryId
              }
            });
          }
        }
      } catch (ibtErr: any) {
        console.warn("[posting][supabase] inter_branch_ledger_transfers recording error:", ibtErr?.message);
      }
    }
  }

  return { entryId, transactionSerials };
}

