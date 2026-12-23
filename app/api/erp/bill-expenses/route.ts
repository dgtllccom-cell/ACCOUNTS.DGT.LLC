import { z } from "zod";
import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorize, resolveReportScope, enforceScopeFilters } from "@/lib/permissions/middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields, localizeJoinedNames } from "@/lib/i18n/localize-records";
import { assertBillExpenseModuleAllowed, canChooseExpenseSection, effectiveExpenseSection, modulesForSection } from "@/lib/permissions/bill-expense-domain";
import { sumByCurrency, singleCurrency } from "@/lib/finance/currency-totals";

import { billTotalInBranchCurrency, transferredToExpenses } from "@/lib/expenses/bill-register";

export const dynamic = "force-dynamic";

const MODULES = ["purchase_booking", "local_purchase", "sales_booking", "local_sales", "shipping_bl", "clearing_bill"] as const;

/**
 * GET /api/erp/bill-expenses
 *   ?module=purchase_booking|local_purchase|sales_booking|local_sales|shipping_bl|clearing_bill
 *   ?countryId= &branchId= &status=open|in_progress|closed|all
 *   ?eligibility=active|withdrawn|all   (default active)
 *   ?q= &limit=
 *
 * Every eligible submitted source bill auto-appears here (via the
 * bill_expenses_sync_from_source DB trigger). This endpoint only READS the
 * register; it never creates a source transaction. Country/branch scope is
 * enforced server-side — a user cannot widen it with query params.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorize(session, { resource: "reports", action: "read" });

    const scope = resolveReportScope(session);
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));

    const { effectiveCountryId, effectiveBranchId } = enforceScopeFilters(
      scope,
      sp.get("countryId") && sp.get("countryId") !== "all" ? sp.get("countryId") : null,
      sp.get("branchId") && sp.get("branchId") !== "all" ? sp.get("branchId") : null
    );

    const moduleFilter = MODULES.includes((sp.get("module") ?? "") as any) ? sp.get("module") : null;
    // Business and Shipping Line expenses stay separate: the login's operational domain decides which source modules it may see.
    if (moduleFilter) assertBillExpenseModuleAllowed(session, moduleFilter);
    // section = all | business | shipping (only logins explicitly authorized for both domains can pick; everyone else is pinned to theirs)
    const section = effectiveExpenseSection(session, sp.get("section"));
    const domainModules = [...modulesForSection(section)];
    // `modules=a,b,c` — restrict to a set (used by the top-menu Purchase/Sales sections)
    const modulesSet = (sp.get("modules") || "")
      .split(",")
      .map((m) => m.trim())
      .filter((m): m is (typeof MODULES)[number] => MODULES.includes(m as any));
    const sourceId = sp.get("sourceId") ? z.string().uuid().parse(sp.get("sourceId")) : null;
    const statusFilter = sp.get("status") && sp.get("status") !== "all" ? sp.get("status") : null;
    const eligibility = sp.get("eligibility") || "active";
    const q = (sp.get("q") || "").trim();
    const limit = Math.min(Math.max(Number(sp.get("limit") || 500), 1), 2000);

    const rows = await withLocalPg(async (sql) => {
      // bill types saved from the transfer form without an amount (migration 20261290) — skipped until it is applied
      const [pt] = await sql`select to_regclass('public.bill_expense_pending_bills') is not null as ok`;
      const pendingJoin = pt?.ok
        ? sql`left join lateral (
            select coalesce(jsonb_agg(jsonb_build_object('id', pb.id, 'seq', pb.seq, 'kind', pb.expense_kind, 'typeLabel', pb.type_label,
                     'partyMode', pb.party_mode, 'partyLabel', pb.party_label, 'createdAt', pb.created_at) order by pb.seq), '[]'::jsonb) as items
            from public.bill_expense_pending_bills pb where pb.bill_expense_id = be.id and pb.status = 'pending'
          ) pd on true`
        : sql`left join lateral (select '[]'::jsonb as items) pd on true`;
      return sql`
        select
          be.id, be.source_module, be.source_id, be.source_table,
          be.bill_no, be.manual_bill_no, be.bill_date, be.transaction_date,
          case when be.source_table = 'purchase_orders' then (select count(distinct coalesce(lr.loading_batch_id::text,nullif(lr.loading_batch_no::text,''),lr.id::text))::int from public.purchase_loading_records lr where lr.purchase_order_id=be.source_id and lr.deleted_at is null and lr.loading_status <> 'cancelled' and lr.country_id is not distinct from be.country_id and (be.city_branch_id is null or lr.city_branch_id=be.city_branch_id)) else 0 end as loading_count,
          be.country_id, be.country_branch_id, be.city_branch_id,
          be.party_account_no, be.party_name, be.party_company_id,
          be.currency, be.original_bill_amount,
          be.expense_total + lb.total as expense_total, be.expense_count + lb.bills as expense_count,
          lk.items as linked_bills, pd.items as pending_bills, gd.goods_name, gd.goods_qty, gd.goods_unit, gd.own_account_name, gd.own_account_no,
          src.local_total as source_local_total, src.original_total as source_original_total, src.rate as source_rate,
          be.eligibility, be.source_status, be.status, be.created_at, be.updated_at,
          c.name  as country_name, c.iso2 as country_code,
          upper(coalesce(cib.local_currency, c.currency_code, be.currency)) as functional_currency,
          cb.name as country_branch_name, cb.code as country_branch_code,
          cib.city_name as city_branch_name, cib.code as city_branch_code
        from public.bill_expenses be
        left join public.countries        c   on c.id   = be.country_id
        left join public.country_branches cb  on cb.id  = be.country_branch_id
        left join public.city_branches    cib on cib.id = be.city_branch_id
        left join lateral (
          select coalesce(sum(el.grand_amount), 0) as total, count(distinct eb.id)::int as bills
          from public.expenses_bills eb
          join public.expenses_bill_lines el on el.bill_id = eb.id
          where eb.bill_expense_id = be.id and eb.deleted_at is null
        ) lb on true
        left join lateral (
          -- each linked expense bill (Clearing Agent / Truck / Customs / …) listed under the row's "Expenses" column
          -- owner 23-Dec-2026: 1 2 3 … per bill; a click shows where each went (credit account), date, amount, posted or not
          select coalesce(jsonb_agg(jsonb_build_object(
                   'id', eb.id, 'serialNo', eb.serial_no, 'kind', eb.expense_kind, 'billDate', eb.bill_date, 'createdAt', eb.created_at,
                   'currency', eb.base_currency, 'posted', coalesce(eb.transferred_to_roznamcha, false),
                   'total', (select coalesce(sum(x.grand_amount), 0) from public.expenses_bill_lines x where x.bill_id = eb.id),
                   'toName', (select coalesce(ea.name, l.name) from public.ledgers l left join public.enterprise_accounts ea on ea.id = l.enterprise_account_id where l.id::text = eb.credit_ledger_id::text),
                   'branchName', case when eb.branch_id::text is distinct from be.city_branch_id::text
                                      then (select cb2.city_name from public.city_branches cb2 where cb2.id::text = eb.branch_id::text) end
                 ) order by eb.created_at, eb.id), '[]'::jsonb) as items
          from public.expenses_bills eb
          where eb.bill_expense_id = be.id and eb.deleted_at is null
        ) lk on true
        ${pendingJoin}
        left join lateral (
          -- goods, quantity and the bill's own purchase / sales account (display only)
          select
            coalesce(po.form_data->'goodsEntries'->0->>'goodsName', so.form_data->'goodsEntries'->0->>'goodsName', lp.goods_name) as goods_name,
            coalesce(
              (select sum(nullif(g->>'qtyNo', '')::numeric) from jsonb_array_elements(case when jsonb_typeof(po.form_data->'goodsEntries') = 'array' then po.form_data->'goodsEntries' else '[]'::jsonb end) g where (g->>'qtyNo') ~ '^-?[0-9.]+$'),
              (select sum(nullif(g->>'qtyNo', '')::numeric) from jsonb_array_elements(case when jsonb_typeof(so.form_data->'goodsEntries') = 'array' then so.form_data->'goodsEntries' else '[]'::jsonb end) g where (g->>'qtyNo') ~ '^-?[0-9.]+$'),
              lp.numbers) as goods_qty,
            coalesce(po.form_data->'goodsEntries'->0->>'qtyName', so.form_data->'goodsEntries'->0->>'qtyName', lp.quantity_name) as goods_unit,
            coalesce(nullif(po.form_data->'form'->>'purchaseAccountName', ''), nullif(so.form_data->'form'->>'salesAccountName', ''), lp_acc.name) as own_account_name,
            coalesce(nullif(po.form_data->'form'->>'purchaseAccountNo', ''), nullif(so.form_data->'form'->>'salesAccountNo', ''), nullif(lp.purchase_account_no, '')) as own_account_no
          from (select 1) one
          left join public.purchase_orders po on be.source_table = 'purchase_orders' and po.id = be.source_id
          left join public.sales_orders so on be.source_table = 'sales_orders' and so.id = be.source_id
          left join public.local_purchases lp on be.source_table = 'local_purchases' and lp.id = be.source_id
          left join lateral (select ea.name from public.enterprise_accounts ea
            where nullif(lp.purchase_account_no, '') is not null and (ea.code = lp.purchase_account_no or ea.account_number = lp.purchase_account_no) limit 1) lp_acc on true
        ) gd on true
        left join lateral (
          select po.order_total as local_total, po.total_goods_original as original_total, po.exchange_rate as rate
          from public.purchase_orders po where be.source_table = 'purchase_orders' and po.id = be.source_id
          union all
          select so.order_total, so.total_goods_original, so.exchange_rate
          from public.sales_orders so where be.source_table = 'sales_orders' and so.id = be.source_id
          union all
          select null, null, lp.exchange_rate
          from public.local_purchases lp where be.source_table = 'local_purchases' and lp.id = be.source_id
        ) src on true
        where be.deleted_at is null
          and ${transferredToExpenses(sql)}
          and be.source_module = any(${domainModules})
          ${eligibility === "all" ? sql`` : sql`and be.eligibility = ${eligibility}`}
          ${sourceId ? sql`and be.source_id=${sourceId}::uuid` : sql``}
          ${moduleFilter ? sql`and be.source_module = ${moduleFilter}` : sql``}
          ${modulesSet.length ? sql`and be.source_module = any(${modulesSet})` : sql``}
          ${statusFilter ? sql`and be.status = ${statusFilter}` : sql``}
          ${effectiveCountryId ? sql`and be.country_id = ${effectiveCountryId}` : sql``}
          ${effectiveBranchId ? sql`and be.city_branch_id = ${effectiveBranchId}` : sql``}
          ${
            q
              ? sql`and (be.bill_no ilike ${`%${q}%`} or be.manual_bill_no ilike ${`%${q}%`}
                        or be.party_name ilike ${`%${q}%`} or be.party_account_no ilike ${`%${q}%`})`
              : sql``
          }
        order by be.transaction_date desc nulls last, be.created_at desc
        limit ${limit}
      `;
    });

    let localizedRows: any[] = rows ?? [];
    try {
      localizedRows = await localizeRecordFields<any>(localizedRows, "bill_expenses", ["party_name"], lang);
      localizedRows = await localizeJoinedNames<any>(localizedRows, lang, [
        { idField: "country_id", nameField: "country_name", table: "countries" }
      ]);
    } catch {
      // keep original names on failure
    }

    const list = localizedRows.map((r: any) => {
      const billTotal = billTotalInBranchCurrency({
        sourceLocalTotal: r.source_local_total,
        amount: r.original_bill_amount,
        currency: r.currency,
        functionalCurrency: r.functional_currency,
        rate: r.source_rate
      });
      return {
      id: r.id,
      sourceModule: r.source_module,
      sourceId: r.source_id,
      sourceTable: r.source_table,
      billNo: r.bill_no,
      loadingCount: Number(r.loading_count || 0),
      manualBillNo: r.manual_bill_no,
      billDate: r.bill_date,
      transactionDate: r.transaction_date,
      countryId: r.country_id,
      countryName: r.country_name,
      countryCode: r.country_code,
      countryBranchId: r.country_branch_id,
      countryBranchName: r.country_branch_name,
      cityBranchId: r.city_branch_id,
      cityBranchName: r.city_branch_name,
      branchLabel:
        r.city_branch_name || r.country_branch_name || r.country_name || "—",
      partyAccountNo: r.party_account_no,
      partyName: r.party_name,
      currency: r.currency,
      functionalCurrency: r.functional_currency,
      originalBillAmount: Number(r.original_bill_amount || 0),
      billTotal,
      originalCurrencyTotal: Number(r.source_original_total || 0),
      finalTotal: billTotal == null ? null : +(billTotal + Number(r.expense_total || 0)).toFixed(2),
      expenseTotal: Number(r.expense_total || 0),
      expenseCount: Number(r.expense_count || 0),
      linkedBills: (Array.isArray(r.linked_bills) ? r.linked_bills : []).map((b: any) => ({
        id: String(b.id), serialNo: String(b.serialNo ?? ""), kind: b.kind ?? null,
        billDate: b.billDate ?? null, createdAt: b.createdAt ?? null, currency: b.currency ?? null, posted: !!b.posted,
        total: Number(b.total || 0), toName: b.toName ?? null, branchName: b.branchName ?? null
      })),
      pendingBills: (Array.isArray(r.pending_bills) ? r.pending_bills : []).map((b: any) => ({
        id: String(b.id), seq: Number(b.seq || 0), kind: b.kind ?? "other", typeLabel: String(b.typeLabel ?? ""),
        partyMode: b.partyMode ?? "direct", partyLabel: b.partyLabel ?? null, createdAt: b.createdAt ?? null
      })),
      goodsName: r.goods_name ?? null,
      goodsQty: r.goods_qty == null ? null : Number(r.goods_qty),
      goodsUnit: r.goods_unit ?? null,
      ownAccountName: r.own_account_name ?? null,
      ownAccountNo: r.own_account_no ?? null,
      eligibility: r.eligibility,
      sourceStatus: r.source_status,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at
      };
    });

    const originalByCurrency = sumByCurrency(list, (x) => x.functionalCurrency, (x) => x.billTotal ?? 0);
    const finalByCurrency = sumByCurrency(list, (x) => x.functionalCurrency, (x) => x.finalTotal ?? 0);
    // a total is shown only when every row is in one currency and every bill could be converted
    const finalComplete = finalByCurrency.length <= 1 && list.every((x) => x.finalTotal != null);
    const expenseByCurrency = sumByCurrency(list, (x) => x.functionalCurrency, (x) => x.expenseTotal);
    const summary = {
      totalBills: list.length,
      byModule: MODULES.reduce<Record<string, number>>((acc, m) => {
        acc[m] = list.filter((x) => x.sourceModule === m).length;
        return acc;
      }, {}),
      // Money is totalled PER currency — never one number across countries. The scalar totals are kept only when every row
      // is in one currency (otherwise null, and the UI shows the per-currency lists).
      originalByCurrency,
      expenseByCurrency,
      currency: singleCurrency(originalByCurrency),
      originalTotal: singleCurrency(originalByCurrency) ? originalByCurrency[0].total : null,
      expenseTotal: originalByCurrency.length <= 1 && expenseByCurrency.length <= 1 ? (expenseByCurrency[0]?.total ?? 0) : null,
      mixedCurrency: originalByCurrency.length > 1,
      finalTotal: finalComplete ? (finalByCurrency[0]?.total ?? 0) : null,
      withExpenses: list.filter((x) => x.expenseCount > 0).length
    };

    return apiOk({
      scope: { level: scope.level, countryId: effectiveCountryId, branchId: effectiveBranchId, label: scope.scopeLabel },
      section,
      canChooseSection: canChooseExpenseSection(session),
      summary,
      rows: list,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return handleApiError(error);
  }
}
