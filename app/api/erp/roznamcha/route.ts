/* eslint-disable @typescript-eslint/no-explicit-any */
import { sqlInvestmentEntryVisible, filterInvestmentRows } from "@/lib/investment/access";
import { canViewUsd as mayViewUsd } from "@/lib/roznamcha/can-view-usd";
import { applyDailyUsdRates } from "@/lib/roznamcha/daily-usd-rate";
import { attachLocalPurchaseSource } from "@/lib/roznamcha/local-purchase-source";
import { NextRequest } from "next/server";
import { apiCreated, apiOk, handleApiError } from "@/lib/api/response";
import { roznamchaPostingSchema } from "@/lib/api/erp-validation";
import { authorizeApiScope, getScopeFromSearchParams } from "@/lib/api/scope-middleware";
import { assertRoznamchaCityBranch } from "@/lib/api/roznamcha-branch-guard";
import { requireErpSession } from "@/lib/auth/session";
import { roznamchaService } from "@/lib/services/roznamcha-service";
import { createApiSupabaseClient } from "@/lib/api/supabase";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { allocateFormSerials } from "@/lib/services/form-serials";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";
import { roznamchaTranslationFields } from "@/lib/i18n/roznamcha-entry-translations";
import { translateMasterRecord } from "@/lib/services/translation-trigger-service";
import { revalidatePath } from "next/cache";
import { withLocalPg } from "@/lib/db/local-postgres";
import { normalizeLanguage } from "@/lib/services/enterprise-multilingual-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames, trustedTranslationMap } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";
export const revalidate = 0;

import {
  postRoznamchaWithErpSession,
  toNumber,
  createOperationalPostingPlan,
  localizeRoznamchaEntryLines,
} from "./posting";

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const scope = getScopeFromSearchParams(request);
    const requestedLimit = Number(request.nextUrl.searchParams.get("limit") ?? "100");
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 500) : 100;
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const fromDate = request.nextUrl.searchParams.get("fromDate")?.trim();
    const toDate = request.nextUrl.searchParams.get("toDate")?.trim();
    // Never skip narration resolution based on lang === "en" — the base DB column may
    // hold non-English source text (see localizeRecordNames rule established earlier
    // this session for the same class of bug on other tables).
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const canViewUsd = mayViewUsd(session);
    const isStaffOnly =
      !session.isSuperAdmin &&
      session.roles.includes("staff_user") &&
      !session.roles.some((r) => ["country_admin", "main_branch_admin", "city_branch_admin", "branch_admin", "accountant", "cashier", "admin"].includes(r));

    authorizeApiScope(session, {
      resource: "roznamcha",
      action: "read",
      ...scope
    });

    // Root-cause bypass (see postRoznamchaWithErpSession above): the Supabase client's
    // reads are RLS-gated on auth.uid(), which is always NULL under the temp-session
    // bootstrap login, so the query below silently returns zero rows even for entries
    // that were just posted. Try a direct-Postgres read first; only fall back to the
    // Supabase-client path when DATABASE_URL isn't configured for this environment.
    const viaPg = await withLocalPg(async (sql) => {
      let cityIds: string[] = [];
      let countryBranchIds: string[] = [];
      let countryIds: string[] = [];
      if (!session.isSuperAdmin) {
        for (const assignment of session.assignments) {
          if (assignment.cityBranchId) cityIds.push(assignment.cityBranchId);
          else if (assignment.countryBranchId) countryBranchIds.push(assignment.countryBranchId);
          else if (assignment.countryId) countryIds.push(assignment.countryId);
        }
        cityIds = [...new Set(cityIds)];
        countryBranchIds = [...new Set(countryBranchIds)];
        countryIds = [...new Set(countryIds)];
        if (cityIds.length === 0 && countryBranchIds.length === 0 && countryIds.length === 0) {
          return { entries: [] as any[] };
        }
      }

      const safeSearch = search ? search.replace(/[%,]/g, "") : null;

      // Business/Shipping domain visibility: Super Admin and a "both"-domain assignment
      // (Branch Operations Admin) see every domain; a single-domain user only sees their
      // own domain, PLUS any legacy/unclassified entry (operational_domain IS NULL) posted
      // before this column was populated, so existing historical data never disappears.
      // An unclassified entry belongs to its branch's domain: one posted on a Business branch is
      // Business data and is not shown to a Shipping-only login (and vice versa). Only entries on a
      // shared ("both") branch or without a branch domain stay visible to both.
      const domainAllowed = session.isSuperAdmin || session.operationalDomains?.includes("both")
        ? null
        : (session.operationalDomains ?? ["business"]);

      const entryRows = await sql`
        select
          e.id, e.type, e.country_id, e.country_branch_id, e.city_branch_id,
          e.journal_no, e.voucher_no, e.super_admin_serial_number, e.country_transaction_serial_number,
          e.branch_transaction_serial_number, e.main_branch_transaction_serial, e.city_branch_transaction_serial,
          e.entry_serial_number, e.entry_date, e.payment_method_id, e.reference_no, e.narration, e.status,
          e.created_by, e.approved_by, e.approved_at, e.posted_at, e.created_at, e.updated_at,
          e.source_module, e.source_transaction_type, e.source_transaction_id, e.source_reference_no,
          e.operational_domain,
          case when c.id is not null then jsonb_build_object('name', c.name, 'currency_code', c.currency_code) else null end as countries,
          case when cb.id is not null then jsonb_build_object('name', cb.name, 'code', cb.code) else null end as country_branches,
          case when cib.id is not null then jsonb_build_object('name', cib.name, 'code', cib.code) else null end as city_branches,
          case when pm.id is not null then jsonb_build_object('name', pm.name, 'code', pm.code) else null end as payment_methods,
          case when cp.id is not null then jsonb_build_object('full_name', cp.full_name) else null end as profiles,
          case when ap.id is not null then jsonb_build_object('full_name', ap.full_name) else null end as approver_profile
        from public.roznamcha_entries e
        left join public.countries c on c.id = e.country_id
        left join public.country_branches cb on cb.id = e.country_branch_id
        left join public.city_branches cib on cib.id = e.city_branch_id
        left join public.payment_methods pm on pm.id = e.payment_method_id
        left join public.profiles cp on cp.id = e.created_by
        left join public.profiles ap on ap.id = e.approved_by
        where e.deleted_at is null
          -- Reversed (cancelled) originals and REV- reversal vouchers stay in the ledger and audit trail but are
          -- not active rows, so the list shows one live row per entry.
          and e.status <> 'cancelled'
          and e.voucher_no not like 'REV-%'
          and not exists (
            select 1 from public.roznamcha_reversals rv where rv.reversal_roznamcha_entry_id = e.id
          )
          and (${scope.countryId ? sql`e.country_id = ${scope.countryId}` : sql`true`})
          and (${scope.countryBranchId ? sql`e.country_branch_id = ${scope.countryBranchId}` : sql`true`})
          and (${scope.cityBranchId ? sql`e.city_branch_id = ${scope.cityBranchId}` : sql`true`})
          and (${session.isSuperAdmin
            ? sql`true`
            : sql`(e.city_branch_id = any(${cityIds}) or e.country_branch_id = any(${countryBranchIds}) or e.country_id = any(${countryIds}))`})
          and (${isStaffOnly ? sql`e.created_by = ${session.userId}::uuid` : sql`true`})
          and (${domainAllowed ? sql`(
                e.operational_domain = any(${domainAllowed})
                or (e.operational_domain is null and (
                  coalesce(cib.operational_domain, cb.operational_domain) is null
                  or coalesce(cib.operational_domain, cb.operational_domain) = 'both'
                  or coalesce(cib.operational_domain, cb.operational_domain) = any(${domainAllowed})
                ))
              )` : sql`true`})
          and (${fromDate ? sql`e.entry_date::date >= ${fromDate}::date` : sql`true`})
          and (${toDate ? sql`e.entry_date::date <= ${toDate}::date` : sql`true`})
          and (${safeSearch ? sql`(
                e.journal_no ilike ${"%" + safeSearch + "%"}
                or e.voucher_no ilike ${"%" + safeSearch + "%"}
                or e.reference_no ilike ${"%" + safeSearch + "%"}
                or e.super_admin_serial_number ilike ${"%" + safeSearch + "%"}
                or e.country_transaction_serial_number ilike ${"%" + safeSearch + "%"}
                or e.branch_transaction_serial_number ilike ${"%" + safeSearch + "%"}
              )` : sql`true`})
          and ${sqlInvestmentEntryVisible(sql, session, "e.id")}
        order by e.entry_date desc
        limit ${limit}
      `;

      const entryIds = entryRows.map((r: any) => r.id);
      const lineRows = entryIds.length
        ? await sql`
            select
              rl.id, rl.roznamcha_entry_id, rl.payment_entry_type, rl.debit, rl.credit, rl.currency, rl.ledger_id,
              rl.description, rl.account_number, rl.manual_reference_number, rl.customer_number,
              rl.super_admin_serial_number, rl.country_transaction_serial_number, rl.branch_transaction_serial_number,
              rl.entry_serial_number, rl.country_serial_number, rl.branch_serial_number,
              rl.usd_rate, rl.usd_amount,
              case when l.id is not null then jsonb_build_object(
                'id', l.id, 'code', l.code, 'name', l.name,
                'city_branches', case when lcb.id is not null then jsonb_build_object('name', lcb.name) else null end,
                'country_branches', case when lcbr.id is not null then jsonb_build_object('name', lcbr.name) else null end
              ) else null end as ledgers,
              case when acc.id is not null then jsonb_build_object('id', acc.id, 'code', acc.code, 'name', acc.name) else null end as accounts
            from public.roznamcha_lines rl
            left join public.ledgers l on l.id = rl.ledger_id
            left join public.city_branches lcb on lcb.id = l.city_branch_id
            left join public.country_branches lcbr on lcbr.id = l.country_branch_id
            left join public.accounts acc on acc.id = rl.account_id
            where rl.roznamcha_entry_id = any(${entryIds})
          `
        : [];

      const linesByEntry = new Map<string, any[]>();
      for (const line of lineRows as any[]) {
        const key = line.roznamcha_entry_id;
        if (!linesByEntry.has(key)) linesByEntry.set(key, []);
        linesByEntry.get(key)!.push(line);
      }

      const entries = (entryRows as any[]).map((e) => ({ ...e, roznamcha_lines: linesByEntry.get(e.id) ?? [] }));
      return { entries };
    });

    if (viaPg) {
      const narrationResolved = await localizeRecordNames(viaPg.entries, "roznamcha_entries", "narration", lang);
      const resolvedEntries = await localizeRoznamchaEntryLines(narrationResolved, lang);
      if (!canViewUsd) {
        for (const entry of resolvedEntries) {
          for (const line of (entry as any).roznamcha_lines || []) {
            line.usd_rate = null;
            line.usd_amount = null;
          }
        }
      }
      const rated = canViewUsd ? await applyDailyUsdRates(resolvedEntries as any[]) : (resolvedEntries as any[]);
      return apiOk({ entries: await attachLocalPurchaseSource(rated), limit });
    }

    const supabase = (await createApiSupabaseClient()) as any;
    let query = supabase
      .from("roznamcha_entries")
      .select(
        // Disambiguate profiles embedding (created_by vs approved_by) by pinning to the FK.
        // We keep the `profiles` key in the response for backward compatibility with the UI types.
        "id, type, country_id, countries(name,currency_code), country_branch_id, country_branches(name,code,operational_domain), city_branch_id, city_branches(name,code,operational_domain), journal_no, voucher_no, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number, main_branch_transaction_serial, city_branch_transaction_serial, entry_serial_number, entry_date, payment_method_id, payment_methods(name,code), reference_no, narration, status, created_by, profiles!roznamcha_entries_created_by_fkey(full_name), approved_by, approver_profile:profiles!roznamcha_entries_approved_by_fkey(full_name), approved_at, posted_at, created_at, updated_at, source_module, source_transaction_type, source_transaction_id, source_reference_no, operational_domain, roznamcha_lines(id, payment_entry_type, description, debit, credit, currency, ledger_id, ledgers(id, code, name, city_branches(name), country_branches(name)), accounts(id, code, name), account_number, manual_reference_number, customer_number, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number, entry_serial_number, country_serial_number, branch_serial_number, usd_rate, usd_amount)"
      )
      .is("deleted_at", null)
      // Same active-row rule as the direct-Postgres path: no cancelled originals, no REV- reversal vouchers.
      .neq("status", "cancelled")
      .not("voucher_no", "like", "REV-%")
      .order("entry_date", { ascending: false });

    // Enforce scope isolation:
    // If explicit scope parameters are provided, filter by them.
    if (scope.countryId) {
      query = query.eq("country_id", scope.countryId);
    }
    if (scope.countryBranchId) {
      query = query.eq("country_branch_id", scope.countryBranchId);
    }
    if (scope.cityBranchId) {
      query = query.eq("city_branch_id", scope.cityBranchId);
    }

    // Restrict non-super users by their explicit role assignments, not by the
    // resolved hierarchy arrays. The resolved arrays intentionally contain
    // parent context and using them as grants can broaden city-branch access.
    if (!session.isSuperAdmin) {
      const orConditions = [...new Set(session.assignments.map((assignment) => {
        if (assignment.cityBranchId) {
          return `city_branch_id.eq.${assignment.cityBranchId}`;
        }
        if (assignment.countryBranchId) {
          return `country_branch_id.eq.${assignment.countryBranchId}`;
        }
        if (assignment.countryId) {
          return `country_id.eq.${assignment.countryId}`;
        }
        return null;
      }).filter((condition): condition is string => Boolean(condition)))];

      if (orConditions.length) {
        query = query.or(orConditions.join(","));
      } else {
        query = query.eq("id", "00000000-0000-0000-0000-000000000000");
      }
    }

    if (isStaffOnly) {
      query = query.eq("created_by", session.userId);
    }

    if (fromDate) query = (query as any).gte("entry_date", fromDate.includes("T") ? fromDate : `${fromDate}T00:00:00.000Z`);
    if (toDate) query = (query as any).lte("entry_date", toDate.includes("T") ? toDate : `${toDate}T23:59:59.999Z`);

    if (search) {
      const safeSearch = search.replace(/[%,]/g, "");
      query = (query as any).or(
        [
          `journal_no.ilike.%${safeSearch}%`,
          `voucher_no.ilike.%${safeSearch}%`,
          `reference_no.ilike.%${safeSearch}%`,
          `super_admin_serial_number.ilike.%${safeSearch}%`,
          `country_transaction_serial_number.ilike.%${safeSearch}%`,
          `branch_transaction_serial_number.ilike.%${safeSearch}%`
        ].join(",")
      );
    }

    const { data, error } = await query.limit(limit);

    if (error) {
      throw new Error(error.message);
    }

    // Same Business/Shipping rule as the direct-SQL path above (an unclassified entry belongs to its branch's domain).
    const fallbackDomains: string[] | null = session.isSuperAdmin || session.operationalDomains?.includes("both")
      ? null
      : (session.operationalDomains ?? ["business"]);
    const entries = (await filterInvestmentRows(session, "entry", data as any[], (e: any) => e.id)).filter((entry: any) => {
      if (!fallbackDomains) return true;
      if (entry.operational_domain) return fallbackDomains.includes(entry.operational_domain);
      const branchDomain = entry.city_branches?.operational_domain ?? entry.country_branches?.operational_domain ?? null;
      return !branchDomain || branchDomain === "both" || fallbackDomains.includes(branchDomain);
    });
    const entryIds = entries.map((entry: any) => entry.id);
    if (entryIds.length) {
      // record_translations sits over per-language base tables with RLS gated on
      // auth.uid()/is_super_admin(), always NULL under this app's temp-session bootstrap —
      // any Supabase client (admin or per-request) silently returns zero rows here (same
      // root cause fixed in lib/services/ledger-report-service.ts). Try direct Postgres first.
      const viaPg = await withLocalPg(async (sql) => sql`
        select record_id, field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source::text as source, corrected_by
        from public.record_translations
        where record_table = 'roznamcha_entries' and record_id = any(${entryIds}::uuid[]) and deleted_at is null
      `);
      let translationRows: any[] | null = viaPg;
      if (!translationRows) {
        const { data, error: translationError } = await supabase.from("record_translations")
          .select("record_id, field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source, corrected_by")
          .eq("record_table", "roznamcha_entries").in("record_id", entryIds).is("deleted_at", null);
        if (translationError) throw new Error(translationError.message);
        translationRows = data;
      }
      for (const row of translationRows || []) {
        const entry = entries.find((item: any) => item.id === row.record_id) as any;
        if (entry) {
          entry.translations ||= {};
          // approved languages only (central trust rule) — a missing language shows the saved text
          entry.translations[row.field_name] = trustedTranslationMap("roznamcha_entries", row.field_name, row.original_text, row);
        }
      }
    }
    const narrationResolved = await localizeRecordNames(entries as any[], "roznamcha_entries", "narration", lang);
    const resolvedEntries = await localizeRoznamchaEntryLines(narrationResolved, lang);

    if (!canViewUsd) {
      for (const entry of resolvedEntries) {
        for (const line of (entry as any).roznamcha_lines || []) {
          line.usd_rate = null;
          line.usd_amount = null;
        }
      }
    }

    return apiOk({
      entries: canViewUsd ? await applyDailyUsdRates(resolvedEntries as any[]) : resolvedEntries,
      limit
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { acquireIdempotencyLock, commitIdempotencySuccess, releaseIdempotencyLock, buildReplayedResponse } from "@/lib/api/idempotency";

export async function POST(request: NextRequest) {
  let idempotencyKey = "";
  let tenantHash = "";
  try {
    const session = await requireErpSession();
    const rawJson = await request.json();

    const lockRes = await acquireIdempotencyLock({
      req: request,
      scopeModule: "ROZNAMCHA",
      userId: session.userId,
      countryId: session.countryIds[0] ?? null,
      cityBranchId: session.cityBranchIds[0] ?? null,
      businessReference: rawJson?.voucherNumber || rawJson?.referenceNo || rawJson?.sourceTransactionType,
      payload: rawJson
    });

    if (lockRes.isReplayed) {
      return buildReplayedResponse(lockRes.responseCode || 201, lockRes.responseBody);
    }

    if (!lockRes.acquired) {
      return handleApiError(new Error("A request with this idempotency key is currently being processed or duplicate submission detected. Please wait."));
    }

    idempotencyKey = lockRes.idempotencyKey;
    tenantHash = lockRes.tenantHash;

    const body = roznamchaPostingSchema.parse(rawJson);

    // Validate that there are no duplicate ledger IDs across the posting lines
    const ledgerIds = body.lines.map(line => line.ledgerId).filter(Boolean);
    const uniqueLedgerIds = new Set(ledgerIds);
    if (ledgerIds.length !== uniqueLedgerIds.size) {
      throw new Error("Duplicate ledger selection is not allowed. Each transaction line must post to a different ledger.");
    }

    // ── Balance Validation: multi-line entries must be balanced (DR = CR) ──
    if (body.mode === "post" && body.lines.length > 1) {
      const debitTotal = body.lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
      const creditTotal = body.lines.reduce((sum, line) => sum + toNumber(line.credit), 0);
      const difference = Math.round((debitTotal - creditTotal) * 10000) / 10000;
      if (difference !== 0) {
        throw new Error(`Entry is not balanced. Debit total: ${debitTotal.toFixed(4)}, Credit total: ${creditTotal.toFixed(4)}, Difference: ${difference.toFixed(4)}`);
      }
    }

    // ── Idempotency Guard: prevent duplicate posting from same source ──
    if (body.mode === "post") {
      const sourceModule = (body as any).sourceModule;
      const sourceTransactionType = (body as any).sourceTransactionType;
      if (sourceModule && sourceTransactionType) {
        const admin = createSupabaseAdminClient() as any;
        const { data: existingEntries } = await admin
          .from("roznamcha_entries")
          .select("id")
          .eq("source_module", sourceModule)
          .eq("source_transaction_type", sourceTransactionType)
          .eq("voucher_no", body.voucherNo)
          .is("deleted_at", null)
          .neq("status", "cancelled")
          .limit(1);

        if (existingEntries && existingEntries.length > 0) {
          throw new Error("A roznamcha entry already exists for this transaction. Duplicate posting is not allowed.");
        }
      }
    }

    authorizeApiScope(session, {
      resource: "roznamcha",
      action: body.mode === "post" ? "post" : "create",
      countryId: body.countryId,
      countryBranchId: body.countryBranchId,
      cityBranchId: body.cityBranchId
    });
    // Shared accounting: retain scope authorization and enforce the login's branch domain.
    await assertRoznamchaCityBranch(session, body.cityBranchId ?? null);

    let postingPlan;
    try {
      postingPlan = roznamchaService.createPostingPlan({
        type: body.type,
        countryId: body.countryId,
        countryBranchId: body.countryBranchId,
        cityBranchId: body.cityBranchId,
        entryDate: body.entryDate,
        journalNo: body.journalNo,
        voucherNo: body.voucherNo,
        narration: body.narration,
        referenceNo: body.referenceNo,
        lines: body.lines
      });
    } catch (error) {
      if (body.lines.length !== 1) throw error;
      postingPlan = createOperationalPostingPlan(body);
    }

    if (body.mode === "validate") {
      return apiOk({
        mode: body.mode,
        balanced: body.lines.length > 1,
        postingPlan
      });
    }

    const result = await postRoznamchaWithErpSession({ sessionUserId: session.userId, session, body });
    let translationStatus: { status: "complete" | "pending"; fields: Record<string, unknown> } = { status: "pending", fields: {} };
    try {
    const fields = roznamchaTranslationFields({ narration: body.narration, lines: body.lines, paymentDetails: body.paymentDetails })
      .map((field) => ({ ...field, translations: body.translations?.[field.fieldName] }));
    const translationResults = await saveVerifiedEnterpriseRecordTranslations({
      recordTable: "roznamcha_entries", recordId: result.entryId, originalLanguage: body.originalLanguage,
      actorId: session.userId, fields, source: "auto"
    });
    translationStatus = {
      status: translationResults.every((item) => item.status === "complete") ? "complete" : "pending",
      fields: Object.fromEntries(translationResults.map((item) => [item.fieldName, { status: item.status, missingLanguages: item.missingLanguages }]))
    };
    } catch (translationError) {
      console.warn("Roznamcha translations remain pending because persistence failed:", translationError);
    }

    // Requirement 9 & 11: Real-time Synchronization
    revalidatePath("/dashboard/roznamcha", "layout");
    revalidatePath("/dashboard/roznamcha/all", "page");
    revalidatePath("/dashboard/reports", "layout");
    revalidatePath("/dashboard/journal", "layout");

    const responseBody = {
      mode: body.mode,
      balanced: body.lines.length > 1,
      entryId: result.entryId,
      ...result.transactionSerials,
      postingPlan,
      translationStatus
    };

    if (idempotencyKey && tenantHash) {
      await commitIdempotencySuccess(idempotencyKey, tenantHash, 201, responseBody);
    }

    return apiCreated(responseBody);
  } catch (error: any) {
    if (idempotencyKey && tenantHash) {
      await releaseIdempotencyLock(idempotencyKey, tenantHash);
    }
    console.error("ROZNAMCHA_POST_ERROR:", error?.message);
    return handleApiError(error);
  }
}
