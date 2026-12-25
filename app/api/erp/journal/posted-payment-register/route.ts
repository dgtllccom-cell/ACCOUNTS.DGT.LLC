import type { NextRequest } from "next/server";
import { z } from "zod";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { canViewUsd } from "@/lib/roznamcha/can-view-usd";
import { sqlLocalSalesSource } from "@/lib/sales/local-sales-source";
import { reconcilePostedBill, paymentScopeCard, type AuditVoucher, type PostedBillInput } from "@/lib/journal/posted-payment-summary";

export const dynamic = "force-dynamic";
const schema = z.object({ area: z.enum(["purchase", "sales"]), source: z.enum(["booking", "local", "all"]).default("all") });
const numeric = (v: unknown): number | null => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const str = (v: unknown) => v == null ? null : String(v);
const upper = (v: unknown) => String(v ?? "").trim().toUpperCase();

/** Reporting only: no writes, no new vouchers, no current-rate or credit-amount fallback.
 * The rate history is append-only; choose the exact accounting entry date/version that
 * existed when its journal was posted, not the latest rate today. Prior/superseded rates
 * remain valid historically. Missing legacy links/rates are surfaced, never guessed.
 */
export async function GET(request: NextRequest) {
  try {
    const { area, source } = schema.parse({ area: request.nextUrl.searchParams.get("area"), source: request.nextUrl.searchParams.get("source") || "all" });
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: area === "purchase" ? "purchases" : "sales", action: "read" });
    const scope = sessionSqlScope(session);
    const showUsd = canViewUsd(session);
    const result = await withReadPg(async sql => {
      const purchaseBills = sql`
        select po.id, 'booking'::text as source, po.country_id, po.country_branch_id, po.city_branch_id,
          po.purchase_order_no::text as bill_no, po.form_data,
          coalesce(to_jsonb(po)->>'purchase_currency', po.currency_code) as original_currency,
          coalesce(po.form_data #>> '{totals,grandPrimaryFinal}', to_jsonb(po)->>'total_goods_original') as original_total,
          (lower(coalesce(po.ledger_posting_status::text,'')) in ('posted','transferred') or lower(coalesce(po.status::text,''))='posted') as is_posted,
          null::text as direct_journal_id, null::text as transfer_payment_id
        from public.purchase_orders po where po.deleted_at is null and ${sqlScopeCondition(sql, scope, "po")}
          and lower(coalesce(po.status::text,'')) not in ('cancelled','canceled','void')
          and ${source !== "local"}
        union all
        select lp.id, 'local'::text, lp.country_id, lp.country_branch_id, lp.city_branch_id,
          coalesce(lp.manual_bill_no, lp.contract_no, lp.journal_serial_no, lp.super_admin_serial, lp.id::text),
          to_jsonb(lp)->'form_data',
          lp.purchase_currency, to_jsonb(lp)->>'final_cost',
          lower(coalesce(lp.status::text,'')) in ('posted','transferred'),
          lp.roznamcha_entry_id::text, null::text
        from public.local_purchases lp where lp.deleted_at is null and ${sqlScopeCondition(sql, scope, "lp")}
          and lower(coalesce(lp.status::text,'')) not in ('cancelled','canceled','void')
          and ${source !== "booking"}
      `;
      const localSales = sqlLocalSalesSource(sql, sql`so.form_data`);
      const saleBills = sql`
        select so.id, case when ${localSales} then 'local' else 'booking' end::text as source,
          so.country_id, so.country_branch_id, so.city_branch_id, so.sales_order_no::text as bill_no, so.form_data,
          coalesce(so.form_data #>> '{form,salesCurrency}', to_jsonb(so)->>'original_currency_code', so.currency_code) as original_currency,
          coalesce(so.form_data #>> '{transferTrace,settlement,original}', to_jsonb(so)->>'total_goods_original') as original_total,
          (lower(coalesce(so.ledger_posting_status::text,'')) in ('posted','transferred') or lower(coalesce(to_jsonb(so)->>'sales_status', to_jsonb(so)->>'status',''))='posted') as is_posted,
          so.form_data #>> '{transferTrace,roznamchaEntryId}' as direct_journal_id,
          coalesce(so.form_data #>> '{transferTrace,paymentId}', so.form_data #>> '{workflow,transferPostedPaymentId}') as transfer_payment_id
        from public.sales_orders so where so.deleted_at is null and ${sqlScopeCondition(sql, scope, "so")}
          and lower(coalesce(to_jsonb(so)->>'sales_status', to_jsonb(so)->>'status','')) not in ('cancelled','canceled','void')
          and (${source === "all"} or (case when ${localSales} then 'local' else 'booking' end) = ${source})
      `;
      const billTypes = area === "purchase" ? ["purchase_booking_transfer","local_purchase_transfer"] : ["sales_transfer_to_payment","sales_booking_transfer"];
      const paymentTypes = area === "purchase"
        ? ["purchase_payment","purchase_order_payment","local_purchase_payment","purchase_advance_payment","purchase_credit_payment","purchase_remaining_payment","daily_payment_advance","daily_payment_credit","daily_payment_remaining","daily_payment_cash","daily_payment_bank","daily_payment_transfer","daily_payment_endorsement"]
        : ["sales_payment","sales_order_payment","sales_advance_payment","sales_remaining_payment","sales_cash_payment","sales_invoice_payment","sales_credit_payment"];
      const paymentCandidates = area === "purchase" ? sql`
        select b.id as bill_id,b.source, p.id::text as candidate_id, p.roznamcha_entry_id as journal_id,
          p.kind::text as kind, p.amount::text as payment_amount, p.currency_code as payment_currency,
          to_jsonb(p)->>'applied_purchase_amount' as applied_original,
          (p.kind::text='booking') as is_bill, (coalesce(to_jsonb(p)->>'posted_to_journal','true') = 'true') as linked
        from bills b join public.purchase_order_payments p on
          ((b.source='booking' and p.purchase_order_id=b.id and p.local_purchase_id is null) or (b.source='local' and p.local_purchase_id=b.id))
        where p.deleted_at is null and p.status='posted'
      ` : sql`
        select b.id as bill_id,b.source, p.id::text as candidate_id,p.roznamcha_entry_id as journal_id,
          p.payment_kind::text as kind,p.amount::text as payment_amount,p.currency_code as payment_currency,null::text as applied_original,
          (p.payment_kind::text='booking' or p.id::text=coalesce(b.transfer_payment_id,'')) as is_bill, true as linked
        from bills b join public.sales_order_payments p on p.sales_order_id=b.id
        where p.deleted_at is null and p.status='posted'
      `;
      return sql`
        with bills as (${area === "purchase" ? purchaseBills : saleBills}),
        candidates as (
          ${paymentCandidates}
          union all
          select b.id,b.source, e.id::text,e.id,'booking',null::text,null::text,null::text,true,true
          from bills b join public.roznamcha_entries e on
            e.source_transaction_id=b.id and e.source_transaction_type=any(${billTypes}::text[])
          where e.deleted_at is null and e.status='posted'
          union all
          select b.id,b.source,e.id::text,e.id,'adjustment',null::text,null::text,null::text,false,true
          from bills b join public.roznamcha_entries e on e.source_transaction_id=b.id and
            e.source_transaction_type in ('purchase_booking_adjustment','sales_booking_adjustment','local_purchase_adjustment','local_sales_adjustment')
          where e.deleted_at is null and e.status='posted'
        ), live_candidates as (
          select x.* from candidates x
          where not exists(select 1 from public.roznamcha_reversals rv
            join public.roznamcha_entries rev on rev.id=rv.reversal_roznamcha_entry_id and rev.deleted_at is null and rev.status='posted'
            join public.roznamcha_entries orig on orig.id=rv.original_roznamcha_entry_id and orig.deleted_at is null
            where x.journal_id in (rv.original_roznamcha_entry_id,rv.reversal_roznamcha_entry_id)
              and not exists (select 1 from public.roznamcha_lines l
                where l.roznamcha_entry_id in (orig.id, rev.id)
                group by l.ledger_id,l.currency having abs(sum(coalesce(l.debit,0)-coalesce(l.credit,0)))>0.005))
        )
        select b.id::text,b.source,b.bill_no,b.country_id::text,c.name as country, b.city_branch_id::text, b.country_branch_id::text, cb.name as city_branch_name, mb.name as country_branch_name,
          coalesce(cb.name,mb.name,'—') as branch, c.currency_code as final_currency,
          b.original_currency,b.original_total,b.is_posted,
          coalesce(b.form_data #>> '{form,paymentType}',b.form_data #>> '{form,paymentCondition}','') as condition,
          x.candidate_id,x.kind,x.payment_amount,x.payment_currency,x.applied_original,
          case when x.is_bill or e.source_transaction_type=any(${billTypes}::text[]) then 'bill'
               when e.source_transaction_type=any(${paymentTypes}::text[]) and x.linked then 'payment'
               else 'unknown' end as role,
          e.id::text as journal_id,e.entry_date::text as entry_date,e.posted_at::text,e.voucher_no,
          e.status='posted' and e.posted_at is not null and x.linked as verified,
          lines.currency,lines.debit,lines.credit,lines.saved_rate,lines.saved_usd,lines.saved_snapshot_verified,
          case when upper(c.currency_code)='USD' then 1
               when (coalesce(x.is_bill,false) or e.source_transaction_type=any(${billTypes}::text[])) = ${area === "purchase"} then dr.debit_rate else dr.credit_rate end as rate,
          dr.id::text as rate_id, dr.effective_from::text as rate_effective_from,dr.debit_rate,dr.credit_rate
        from bills b
        left join public.countries c on c.id=b.country_id
        left join public.city_branches cb on cb.id=b.city_branch_id
        left join public.country_branches mb on mb.id=b.country_branch_id
        left join live_candidates x on x.bill_id=b.id and x.source=b.source
        left join public.roznamcha_entries e on e.id=x.journal_id and e.deleted_at is null
          and e.country_id is not distinct from b.country_id and e.country_branch_id is not distinct from b.country_branch_id
          and e.city_branch_id is not distinct from b.city_branch_id
          and ${sqlScopeCondition(sql, scope, "e")}
        left join lateral (
          select case when count(distinct upper(l.currency))=1 and count(*) filter(where l.currency is null)=0
                       then max(upper(l.currency)) end as currency,
             sum(l.debit) as debit,sum(l.credit) as credit,
             case when count(distinct l.usd_rate) filter(where a.report_amount>0)=1
               then max(l.usd_rate) filter(where a.report_amount>0) end as saved_rate,
             sum(l.usd_amount) filter(where a.report_amount>0) as saved_usd,
             (count(*) filter(where a.report_amount>0)>0
               and count(distinct l.usd_rate) filter(where a.report_amount>0)=1
               and coalesce(bool_and(l.usd_rate is not null and l.usd_rate>0 and l.usd_amount is not null
                 and l.usd_amount>0 and abs(l.usd_amount-round(a.report_amount/nullif(l.usd_rate,0),4))<=0.0001)
                 filter(where a.report_amount>0),false)) as saved_snapshot_verified
          from public.roznamcha_lines l
          cross join lateral (select case when (coalesce(x.is_bill,false) or e.source_transaction_type=any(${billTypes}::text[])) = ${area === "purchase"} then l.debit else l.credit end as report_amount) a
          where l.roznamcha_entry_id=e.id
        ) lines on true
        left join lateral (
          select r.id,r.effective_from,coalesce(r.debit_rate,r.buying_rate) as debit_rate,coalesce(r.credit_rate,r.selling_rate) as credit_rate
          from public.daily_usd_rates r
          where ${showUsd} and r.country_id=b.country_id and upper(r.currency_code)=upper(c.currency_code)
            and (r.country_branch_id is null or r.country_branch_id=b.country_branch_id)
            and r.rate_date<=e.entry_date::date
            and (r.deleted_at is null or r.deleted_at>e.posted_at)
            -- The rate typed in Daily Exchange for the posting day wins, even when it was entered after the posting.
            -- If that day has no rate, the latest earlier day's rate carries forward.
            -- On the chosen day the version that existed at posting stays authoritative (a later backdated correction cannot erase it);
            -- only when nothing existed yet is the first version entered afterwards used.
          order by r.rate_date desc,(r.country_branch_id is not null) desc,
            (r.effective_from<=e.posted_at and r.created_at<=e.posted_at) desc,
            case when r.effective_from<=e.posted_at and r.created_at<=e.posted_at then r.effective_from end desc nulls last,
            r.created_at asc,r.id desc limit 1
        ) dr on true
        where b.is_posted or x.candidate_id is not null
        order by b.source,b.id,x.candidate_id
      `;
    });
    // Do not return a plausible zero if the authoritative SQL data source is unavailable.
    if (result === null) return Response.json({ ok: false, error: { code: "POSTED_PAYMENT_REGISTER_UNAVAILABLE" } }, { status: 503 });
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    // Only localise names already returned by the scoped query; keep original names for stable filters.
    const nameRows = await localizeJoinedNames(result, lang, [
      { idField: "country_id", nameField: "country", table: "countries" },
      { idField: "city_branch_id", nameField: "city_branch_name", table: "city_branches" },
      { idField: "country_branch_id", nameField: "country_branch_name", table: "country_branches" },
    ]).catch(() => result);
    const names = new Map(nameRows.map(r => [String(r.source) + ":" + String(r.id), {
      countryDisplay: String(r.country ?? "—"), branchDisplay: String(r.city_branch_name ?? r.country_branch_name ?? "—"),
    }]));
    const grouped = new Map<string, PostedBillInput>();
    for (const r of result) {
      const key = r.source + ":" + r.id;
      let bill = grouped.get(key);
      if (!bill) {
        bill = { id: String(r.id), area, source: r.source === "local" ? "local" : "booking", billNo: String(r.bill_no ?? r.id),
          countryId: str(r.country_id), branchId: str(r.city_branch_id ?? r.country_branch_id), country: String(r.country ?? "—"), branch: String(r.branch ?? "—"),
          currency: upper(r.final_currency), originalCurrency: upper(r.original_currency), originalTotal: numeric(r.original_total),
          posted: Boolean(r.is_posted), endorsement: /endorsement/i.test(String(r.condition)), vouchers: [] };
        grouped.set(key, bill);
      }
      if (!r.candidate_id) continue;
      const v: AuditVoucher = { id: String(r.candidate_id), journalId: str(r.journal_id),
        role: r.role === "bill" ? "bill" : r.role === "payment" ? "payment" : "unknown",
        kind: String(r.kind ?? ""), date: str(r.entry_date), postedAt: str(r.posted_at), currency: upper(r.currency),
        debit: numeric(r.debit), credit: numeric(r.credit), rate: numeric(r.rate), rateId: str(r.rate_id),
        rateEffectiveFrom: str(r.rate_effective_from), savedRate: numeric(r.saved_rate), savedUsd: numeric(r.saved_usd),
        savedSnapshotVerified: Boolean(r.saved_snapshot_verified),
        debitRate: numeric(r.debit_rate), creditRate: numeric(r.credit_rate), voucherNo: str(r.voucher_no),
        appliedOriginal: numeric(r.applied_original), paymentAmount: numeric(r.payment_amount), paymentCurrency: upper(r.payment_currency),
        verified: Boolean(r.verified) };
      bill.vouchers.push(v);
    }
    return apiOk({ showUsd, scopeCard: paymentScopeCard(showUsd, scope.kind), rows: [...grouped.values()].map(b => ({ ...reconcilePostedBill(b, showUsd), ...names.get(b.source + ":" + b.id) })) });
  } catch (error) {
    return handleApiError(error);
  }
}
