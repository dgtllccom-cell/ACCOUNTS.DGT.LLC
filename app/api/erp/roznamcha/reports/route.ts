import { sqlInvestmentEntryVisible, filterInvestmentRows } from "@/lib/investment/access";
import { attachLocalPurchaseSource } from "@/lib/roznamcha/local-purchase-source";
import { bankReportPgCondition, BANK_REPORT_PAGE_SIZE, filterBankReportEntries, readBankReportPages, type BankAccountClient } from "@/lib/roznamcha/bank-report-filter";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { resolveReportScope } from "@/lib/permissions/middleware";
import { applyDailyUsdRates, canViewUsd } from "@/lib/roznamcha/daily-usd-rate";
import { addPostedRateAudit } from "@/lib/journal/posted-rate-audit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { matchedReversalPairEntryIds } from "@/lib/roznamcha/reversal-pairs";
import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, getScopeFromSearchParams } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createApiSupabaseClient } from "@/lib/api/supabase";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields, localizeJoinedNames } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type RoznamchaEntryCategory = "business" | "bank" | "cash" | "invoice" | "transfer";

const SELECT_COLUMNS =
  "id, type, entry_category, super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number, entry_serial_number, country_id, countries(name,currency_code), country_branch_id, country_branches(name,code), city_branch_id, city_branches(name,code), journal_no, voucher_no, entry_date, posted_at, reference_no, source_reference_no, source_module, source_transaction_type, source_transaction_id, narration, status, created_by, profiles!roznamcha_entries_created_by_fkey(full_name, user_code), created_at, roznamcha_lines(id, payment_entry_type, debit, credit, currency, account_number, ledger_id, usd_rate, usd_amount, ledgers(name, code))";

const DEBIT_LEAN_TYPES = new Set(["cash_receipt", "bank_deposit", "debit"]);

function isDebitLine(paymentEntryType: string | null | undefined) {
  return DEBIT_LEAN_TYPES.has(String(paymentEntryType ?? ""));
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const scope = getScopeFromSearchParams(request);
    const params = request.nextUrl.searchParams;

    authorizeApiScope(session, { resource: "roznamcha", action: "read", ...scope });

    const entryCategory = params.get("entryCategory")?.trim() as RoznamchaEntryCategory | "all" | null;
    const fromDate = params.get("fromDate")?.trim();
    const toDate = params.get("toDate")?.trim();
    const userId = params.get("userId")?.trim();
    const ledgerId = params.get("accountId")?.trim() || params.get("ledgerId")?.trim();
    const debitCredit = params.get("debitCredit")?.trim(); // "debit" | "credit"
    const currency = params.get("currency")?.trim();
    const referenceNo = params.get("referenceNo")?.trim();
    const billNo = params.get("billNo")?.trim();
    const postedSnapshot = params.get("postedSnapshot") === "1";
    const status = postedSnapshot ? "posted" : params.get("status")?.trim();
    const q = params.get("q")?.trim();
    const sortBy = params.get("sortBy")?.trim() || "entry_date";
    const sortDir = params.get("sortDir")?.trim() === "asc" ? "asc" : "desc";
    const page = Math.max(1, Number(params.get("page")) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(params.get("pageSize")) || 25));

    // Root-cause bypass (see postRoznamchaWithErpSession in app/api/erp/roznamcha/route.ts):
    // roznamcha_entries_scope_read-style RLS gates on is_super_admin()/can_access_*(), all
    // keyed off auth.uid(), which is always NULL under the app's temp-session bootstrap
    // login — so the Supabase-client query below silently returns zero rows even for
    // entries that exist. Try a direct-Postgres read first; fall back to the Supabase-client
    // path only when DATABASE_URL isn't configured.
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
          return [] as any[];
        }
      }

      const safeBillNo = billNo ? billNo.replace(/[%,]/g, "") : null;
      const safeQ = q ? q.replace(/[%,]/g, "") : null;
      const safeRef = referenceNo ? referenceNo.replace(/[%,]/g, "") : null;

      // entry_category is unreliable at posting time (purchase/sales/transfer flows hardcode
      // 'business'; cash entries were historically mis-tagged 'bank'), so each report category is
      // resolved from the reliable posting signals source_module / source_transaction_type as well
      // as entry_category. This changes NO data — it only widens the report filter to match how
      // entries are actually recorded. Mapping confirmed with the product owner:
      //   cash     -> source_module='cash_entry' (the genuine cash-book entries)
      //   invoice  -> purchase/expense bills (source_module purchase/local_purchase, or *purchase* txn)
      //   transfer -> any *_transfer transaction type
      //   bank     -> bank-tagged entries excluding the mis-tagged cash ones
      //   business -> general (entry_category='business'); all -> unfiltered
      let categoryCondPg;
      switch (entryCategory) {
        case "cash":
          categoryCondPg = sql`(
            (e.entry_category = 'cash' or e.source_module = 'cash_entry' or e.source_transaction_type in ('Cash Book No.', 'Receipt No.'))
            and e.entry_category is distinct from 'shipping'
          )`;
          break;
        case "invoice":
          categoryCondPg = sql`(
            (e.entry_category = 'invoice' or e.source_module in ('purchase', 'local_purchase') or e.source_transaction_type ilike '%purchase%')
            and e.entry_category is distinct from 'shipping'
          )`;
          break;
        case "transfer":
          categoryCondPg = sql`(
            (e.entry_category = 'transfer' or e.source_transaction_type ilike '%transfer%')
            and e.entry_category is distinct from 'shipping'
          )`;
          break;
        case "bank":
          categoryCondPg = bankReportPgCondition((strings) => sql(strings));
          break;
        case "business":
          categoryCondPg = sql`(
            (
              e.entry_category = 'business'
              or e.entry_category is null
              or e.entry_category in ('bank', 'cash', 'invoice', 'transfer')
              or e.source_module in ('sales', 'purchase', 'local_purchase', 'goods_transfer', 'bill_expenses', 'cash_entry')
            )
            and (e.entry_category is distinct from 'shipping')
            and (e.source_module is null or (e.source_module not ilike '%clearing%' and e.source_module is distinct from 'shipping'))
          )`;
          break;
        default:
          categoryCondPg = sql`true`;
      }

      let orderFragment;
      switch (sortBy) {
        case "voucher_no": orderFragment = sortDir === "asc" ? sql`order by e.voucher_no asc` : sql`order by e.voucher_no desc`; break;
        case "journal_no": orderFragment = sortDir === "asc" ? sql`order by e.journal_no asc` : sql`order by e.journal_no desc`; break;
        case "status": orderFragment = sortDir === "asc" ? sql`order by e.status asc` : sql`order by e.status desc`; break;
        case "created_at": orderFragment = sortDir === "asc" ? sql`order by e.created_at asc` : sql`order by e.created_at desc`; break;
        default: orderFragment = sortDir === "asc" ? sql`order by e.entry_date asc` : sql`order by e.entry_date desc`; break;
      }

      const entryRows = await sql`
        select
          e.id, e.type, e.entry_category, e.super_admin_serial_number, e.country_transaction_serial_number,
          e.branch_transaction_serial_number, e.entry_serial_number, e.country_id, e.country_branch_id, e.city_branch_id,
          e.journal_no, e.voucher_no, e.entry_date, e.posted_at, e.reference_no, e.source_reference_no,
          e.source_module, e.source_transaction_type, e.source_transaction_id, e.narration, e.status, e.created_by, e.created_at,
          case when c.id is not null then jsonb_build_object('name', c.name, 'currency_code', c.currency_code) else null end as countries,
          case when cb.id is not null then jsonb_build_object('name', cb.name, 'code', cb.code) else null end as country_branches,
          case when cib.id is not null then jsonb_build_object('name', cib.name, 'code', cib.code) else null end as city_branches,
          case when cp.id is not null then jsonb_build_object('full_name', cp.full_name, 'user_code', cp.user_code) else null end as profiles
        from public.roznamcha_entries e
        left join public.countries c on c.id = e.country_id
        left join public.country_branches cb on cb.id = e.country_branch_id
        left join public.city_branches cib on cib.id = e.city_branch_id
        left join public.profiles cp on cp.id = e.created_by
        where e.deleted_at is null
          -- matched reversal pair (cancelled original + its REV- entry, zero net per account): not a live transaction;
          -- both stay in the database and in Activity Audit. Same rule as lib/roznamcha/reversal-pairs.ts.
          and not exists (
            select 1
            from public.roznamcha_reversals rv
            join public.roznamcha_entries o on o.id = rv.original_roznamcha_entry_id and o.deleted_at is null
            join public.roznamcha_entries r on r.id = rv.reversal_roznamcha_entry_id and r.deleted_at is null
            where (rv.original_roznamcha_entry_id = e.id or rv.reversal_roznamcha_entry_id = e.id)
              and not exists (
                select 1 from (
                  select l.ledger_id, sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)) as net
                  from public.roznamcha_lines l
                  where l.roznamcha_entry_id in (o.id, r.id)
                  group by l.ledger_id
                ) z where abs(z.net) > 0.005
              )
          )
          and (${categoryCondPg})
          and (${scope.countryId ? sql`e.country_id = ${scope.countryId}` : sql`true`})
          and (${scope.countryBranchId ? sql`e.country_branch_id = ${scope.countryBranchId}` : sql`true`})
          and (${scope.cityBranchId ? sql`e.city_branch_id = ${scope.cityBranchId}` : sql`true`})
          and (${fromDate ? sql`e.entry_date::date >= ${fromDate}::date` : sql`true`})
          and (${toDate ? sql`e.entry_date::date <= ${toDate}::date` : sql`true`})
          and (${userId ? sql`e.created_by = ${userId}` : sql`true`})
          and (${status ? sql`e.status = ${status}` : sql`true`})
          and (${safeRef ? sql`e.reference_no ilike ${"%" + safeRef + "%"}` : sql`true`})
          and (${safeBillNo ? sql`(e.source_reference_no ilike ${"%" + safeBillNo + "%"} or e.reference_no ilike ${"%" + safeBillNo + "%"})` : sql`true`})
          and (${safeQ ? sql`(
                e.journal_no ilike ${"%" + safeQ + "%"}
                or e.voucher_no ilike ${"%" + safeQ + "%"}
                or e.reference_no ilike ${"%" + safeQ + "%"}
                or e.narration ilike ${"%" + safeQ + "%"}
              )` : sql`true`})
          and (${session.isSuperAdmin
            ? sql`true`
            : sql`(e.city_branch_id = any(${cityIds}) or e.country_branch_id = any(${countryBranchIds}) or e.country_id = any(${countryIds}))`})
          and ${sqlInvestmentEntryVisible(sql, session, "e.id")}
        ${orderFragment}
      `;

      const entryIds = (entryRows as any[]).map((r: any) => r.id);
      const lineRows = entryIds.length
        ? await sql`
            select
              rl.id, rl.roznamcha_entry_id, rl.payment_entry_type, rl.debit, rl.credit, rl.currency, rl.account_number, rl.ledger_id, rl.description, rl.usd_rate, rl.usd_amount,
              case when l.id is not null then jsonb_build_object('name', l.name, 'code', l.code) else null end as ledgers
            from public.roznamcha_lines rl
            left join public.ledgers l on l.id = rl.ledger_id
            where rl.roznamcha_entry_id = any(${entryIds})
          `
        : [];

      const linesByEntry = new Map<string, any[]>();
      for (const line of lineRows as any[]) {
        const key = line.roznamcha_entry_id;
        if (!linesByEntry.has(key)) linesByEntry.set(key, []);
        linesByEntry.get(key)!.push(line);
      }

      return (entryRows as any[]).map((e) => ({ ...e, roznamcha_lines: linesByEntry.get(e.id) ?? [] }));
    });

    let rows: any[];
    if (viaPg) {
      rows = viaPg;
    } else {
      const supabase = await createApiSupabaseClient();
      const entries = supabase.from("roznamcha_entries") as any;
      let query = (entryCategory === "bank"
        ? entries.select(SELECT_COLUMNS, { count: "exact" })
        : entries.select(SELECT_COLUMNS)).is("deleted_at", null);

      // Mirror the direct-Postgres category resolution (see categoryCondPg above): resolve each
      // report category from the reliable source_module / source_transaction_type signals, not the
      // unreliable entry_category alone. No data is changed — only the report filter is widened.
      switch (entryCategory) {
        case "cash":
          query = query.or("entry_category.eq.cash,source_module.eq.cash_entry").not("entry_category", "eq", "shipping");
          break;
        case "invoice":
          query = query.or("entry_category.eq.invoice,source_module.eq.purchase,source_module.eq.local_purchase,source_transaction_type.ilike.*purchase*").not("entry_category", "eq", "shipping");
          break;
        case "transfer":
          query = query.or("entry_category.eq.transfer,source_transaction_type.ilike.*transfer*").not("entry_category", "eq", "shipping");
          break;
        case "bank":
          // Do not require bank-tagged headers: Purchase/Sales vouchers can be
          // identified only by their ledger or Account Master code. Preserve
          // SQL's null-safe exclusions and classify the scoped rows below.
          query = query.or("source_module.is.null,source_module.neq.cash_entry")
            .or("entry_category.is.null,entry_category.neq.shipping");
          break;
        case "business":
          query = query.or("entry_category.eq.business,entry_category.is.null,source_module.in.(sales,purchase,local_purchase,goods_transfer,bill_expenses,cash_entry)").not("entry_category", "eq", "shipping");
          break;
        default:
          break; // "all" or null -> no category filter
      }
      if (scope.countryId) query = query.eq("country_id", scope.countryId);
      if (scope.countryBranchId) query = query.eq("country_branch_id", scope.countryBranchId);
      if (scope.cityBranchId) query = query.eq("city_branch_id", scope.cityBranchId);
      if (fromDate) query = query.gte("entry_date", fromDate.includes("T") ? fromDate : `${fromDate}T00:00:00.000Z`);
      if (toDate) query = query.lte("entry_date", toDate.includes("T") ? toDate : `${toDate}T23:59:59.999Z`);
      if (userId) query = query.eq("created_by", userId);
      if (status) query = query.eq("status", status);
      if (referenceNo) query = query.ilike("reference_no", `%${referenceNo.replace(/[%,]/g, "")}%`);
      if (billNo) {
        const safeBillNo = billNo.replace(/[%,]/g, "");
        query = query.or(`source_reference_no.ilike.%${safeBillNo}%,reference_no.ilike.%${safeBillNo}%`);
      }
      if (q) {
        const safeQ = q.replace(/[%,]/g, "");
        query = query.or(
          [
            `journal_no.ilike.%${safeQ}%`,
            `voucher_no.ilike.%${safeQ}%`,
            `reference_no.ilike.%${safeQ}%`,
            `narration.ilike.%${safeQ}%`
          ].join(",")
        );
      }

      // Restrict non-super users to their explicit role assignments (same rule as the
      // existing GET /api/erp/roznamcha handler).
      if (!session.isSuperAdmin) {
        const orConditions = [
          ...new Set(
            session.assignments
              .map((assignment) => {
                if (assignment.cityBranchId) return `city_branch_id.eq.${assignment.cityBranchId}`;
                if (assignment.countryBranchId) return `country_branch_id.eq.${assignment.countryBranchId}`;
                if (assignment.countryId) return `country_id.eq.${assignment.countryId}`;
                return null;
              })
              .filter((condition): condition is string => Boolean(condition))
          )
        ];
        query = orConditions.length ? query.or(orConditions.join(",")) : query.eq("id", "00000000-0000-0000-0000-000000000000");
      }

      const ordered = query.order(sortBy, { ascending: sortDir === "asc" });
      // The old fallback's single Data API response can be capped at 1,000
      // entries. Bank classification must run over the complete scoped result
      // before totals and report pagination are calculated.
      let candidates: any[];
      if (entryCategory === "bank") {
        const bankQuery = ordered.order("id", { ascending: true });
        candidates = await readBankReportPages<any>((from, to) => bankQuery.range(from, to));
      } else {
        const { data, error } = await ordered;
        if (error) throw new Error(error.message);
        candidates = data ?? [];
      }

      // Preserve the existing investment access and matched-reversal exclusions.
      const pairIds = await matchedReversalPairEntryIds(createSupabaseAdminClient());
      if (entryCategory === "bank") {
        const visibleRows: any[] = [];
        for (let i = 0; i < candidates.length; i += BANK_REPORT_PAGE_SIZE) {
          const visible = await filterInvestmentRows(session, "entry", candidates.slice(i, i + BANK_REPORT_PAGE_SIZE), (r: any) => r.id);
          visibleRows.push(...visible.filter((r: any) => !pairIds.has(String(r.id))));
        }
        // Same account-code/ledger/header rule as the direct PostgreSQL query.
        // Never classify or look up accounts for rows excluded by permissions.
        rows = await filterBankReportEntries(visibleRows, supabase as unknown as BankAccountClient);
      } else {
        rows = (await filterInvestmentRows(session, "entry", candidates, (r: any) => r.id)).filter((r: any) => !pairIds.has(String(r.id)));
      }
    }

    const lang = await getRequestLanguage(params.get("lang"));
    try {
      const flat = rows.map((r: any) => ({
        country_id: r.country_id,
        countryNameFlat: r.countries?.name,
        country_branch_id: r.country_branch_id,
        countryBranchNameFlat: r.country_branches?.name,
        city_branch_id: r.city_branch_id,
        cityBranchNameFlat: r.city_branches?.name,
        created_by: r.created_by,
        creatorNameFlat: r.profiles?.full_name
      }));
      const localizedFlat = await localizeJoinedNames<any>(flat, lang, [
        { idField: "country_id", nameField: "countryNameFlat", table: "countries", field: "name" },
        { idField: "country_branch_id", nameField: "countryBranchNameFlat", table: "country_branches", field: "name" },
        { idField: "city_branch_id", nameField: "cityBranchNameFlat", table: "city_branches", field: "name" },
        { idField: "created_by", nameField: "creatorNameFlat", table: "profiles", field: "full_name" }
      ]);

      const allLedgers = rows.flatMap((r: any) => (r.roznamcha_lines ?? []).map((l: any) => l.ledgers).filter((l: any) => l?.name));
      let ledgerNameByRef: Map<any, string> | null = null;
      if (allLedgers.length) {
        // ledgers don't carry their own id in the nested select — match by (code,name) pair via a
        // synthetic id-free lookup is unsafe, so localize using the ledger_id present on each line.
        const ledgerFlat = rows.flatMap((r: any) => (r.roznamcha_lines ?? []).map((l: any) => ({ ledger_id: l.ledger_id, ledgerNameFlat: l.ledgers?.name })));
        const localizedLedgerFlat = await localizeJoinedNames<any>(ledgerFlat, lang, [
          { idField: "ledger_id", nameField: "ledgerNameFlat", table: "ledgers", field: "name" }
        ]);
        ledgerNameByRef = new Map(localizedLedgerFlat.map((l: any) => [l.ledger_id, l.ledgerNameFlat]));
      }

      rows = rows.map((r: any, i: number) => ({
        ...r,
        countries: r.countries ? { ...r.countries, name: localizedFlat[i].countryNameFlat } : r.countries,
        country_branches: r.country_branches ? { ...r.country_branches, name: localizedFlat[i].countryBranchNameFlat } : r.country_branches,
        city_branches: r.city_branches ? { ...r.city_branches, name: localizedFlat[i].cityBranchNameFlat } : r.city_branches,
        profiles: r.profiles ? { ...r.profiles, full_name: localizedFlat[i].creatorNameFlat } : r.profiles,
        roznamcha_lines: (r.roznamcha_lines ?? []).map((l: any) => (
          l.ledgers && ledgerNameByRef?.has(l.ledger_id)
            ? { ...l, ledgers: { ...l.ledgers, name: ledgerNameByRef.get(l.ledger_id) } }
            : l
        ))
      }));
    } catch {
      // keep original names on failure
    }

    // Line-level filters (ledger/currency/debit-credit) applied in-memory after the entry-level
    // query above — current data volume is small; this keeps the query simple and correct without
    // depending on PostgREST embedded-resource filter syntax edge cases.
    if (ledgerId) {
      rows = rows.filter((row) => (row.roznamcha_lines ?? []).some((line: any) => line.ledger_id === ledgerId));
    }
    if (currency) {
      rows = rows.filter((row) => (row.roznamcha_lines ?? []).some((line: any) => line.currency === currency));
    }
    if (debitCredit === "debit" || debitCredit === "credit") {
      rows = rows.filter((row) =>
        (row.roznamcha_lines ?? []).some((line: any) => isDebitLine(line.payment_entry_type) === (debitCredit === "debit"))
      );
    }

    let totalDebit = 0;
    let totalCredit = 0;
    let postedCount = 0;
    let pendingCount = 0;
    for (const row of rows) {
      const lines = row.roznamcha_lines ?? [];
      for (const line of lines) {
        totalDebit += Number(line.debit || 0);
        totalCredit += Number(line.credit || 0);
      }
      if (row.status === "posted" || row.status === "transferred") postedCount += 1;
      else pendingCount += 1;
    }

    const totalCount = rows.length;
    const offset = (page - 1) * pageSize;
    const showUsd = canViewUsd(session);
    const slice = rows.slice(offset, offset + pageSize);
    const pageRows = showUsd
      ? postedSnapshot ? await addPostedRateAudit(slice) : await applyDailyUsdRates(slice)
      : slice.map((row) => ({ ...row, roznamcha_lines: (row.roznamcha_lines ?? []).map((l: any) => ({ ...l, usd_rate: null, usd_amount: null })) }));

    return apiOk({
      entries: await attachLocalPurchaseSource(pageRows as any[]),
      canViewUsd: showUsd,
      // decides what the Branch column shows: code (global), branch names (country), nothing (own branch)
      viewerLevel: resolveReportScope(session).level,
      totalCount,
      page,
      pageSize,
      totalDebit,
      totalCredit,
      netBalance: totalDebit - totalCredit,
      postedCount,
      pendingCount
    });
  } catch (error) {
    return handleApiError(error);
  }
}
