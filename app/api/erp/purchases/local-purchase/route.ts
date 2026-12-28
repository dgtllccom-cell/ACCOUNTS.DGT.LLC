export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope, recordInSessionScope } from "@/lib/api/scope-middleware";
import { assertBusinessCityBranch } from "@/lib/api/branch-scope-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isLocalPurchaseLoadingFirstEnabled } from "@/lib/purchases/local-purchase-loading-first";
import { readLocalPurchaseWarehouseStages } from "@/lib/purchases/local-purchase-warehouse-status";
import { deriveLocalPurchasePostingState } from "@/lib/services/local-purchase-posting-state";
import { z } from "zod";
import { t } from "@/lib/i18n/ui";
import { loadLocalPurchaseDeleteImpact, localPurchaseDeleteBlockers } from "@/lib/purchases/local-purchase-delete-guard";
import { writeAuditLog } from "@/lib/api/supabase";


// NOTE: Schema for local_purchases table is managed via Supabase migrations
// (see supabase/migrations/0076_local_purchases.sql and the main schema).
// Self-healing runtime migrations have been removed for production performance.


const listQuerySchema = z.object({
  countryId: z.string().uuid().optional(),
  countryBranchId: z.string().uuid().optional(),
  cityBranchId: z.string().uuid().optional(),
  status: z.enum(["draft", "accepted", "transferred", "posted"]).optional(),
});

const localPurchaseCreateSchema = z.object({
  // Resolved server-side from the branch's legal company when omitted (see POST).
  companyId: z.string().uuid().nullable().optional(),
  countryId: z.string().uuid(),
  countryBranchId: z.string().uuid(),
  cityBranchId: z.string().uuid().nullable().optional(),
  goodsId: z.string().uuid().nullable().optional(),
  purchaseAccountNo: z.string().trim().min(1, "A debit purchase ledger is required."),
  salesAccountNo: z.string().trim().nullable().optional(),
  brokerAccountNo: z.string().nullable().optional(),
  contractNo: z.string().nullable().optional(),
  brand: z.string().nullable().optional(),
  size: z.string().nullable().optional(),
  chassisCode: z.string().nullable().optional(),
  lotNo: z.string().nullable().optional(),
  // Empty only while a Step 1 draft has no goods line yet; accept refuses a bill without goods.
  goodsName: z.string().trim().max(2000).default(""),
  supplierName: z.string().nullable().optional(),
  paymentMode: z.string().default("Cash"),
  shippingMode: z.string().default("Local Market"),
  originCountryId: z.string().uuid().nullable().optional(),
  originCountryName: z.string().default("Local"),
  advancePercentage: z.coerce.number().default(0),
  advanceAmount: z.coerce.number().default(0),
  remainingBalance: z.coerce.number().default(0),
  warehouseName: z.string().nullable().optional(),
  warehouseId: z.string().uuid().nullable().optional(),
  supplierPersonId: z.string().uuid().nullable().optional(),
  warehousePlotNo: z.string().nullable().optional(),
  transferDate: z.string().nullable().optional(),
  truckNo: z.string().nullable().optional(),
  driverName: z.string().nullable().optional(),
  quantityName: z.string().default("Bags"),
  quantityKgs: z.coerce.number().min(0),
  totalGrossWeight: z.coerce.number().min(0),
  emptyKgs: z.coerce.number().min(0),
  netWeight: z.coerce.number().min(0),
  divideKgs: z.coerce.number().min(0),
  numbers: z.coerce.number().min(0),
  rateType: z.string().default("per_kg"),
  purchaseRate: z.coerce.number().min(0),
  purchaseCurrency: z.string().default("USD"),
  exchangeRate: z.coerce.number().min(0),
  localCurrency: z.string().default("PKR"),
  purchaseCost: z.coerce.number().min(0),
  applyTax: z.string().default("No"),
  taxType: z.string().default("VAT"),
  taxPercentage: z.coerce.number().default(0),
  taxAmount: z.coerce.number().default(0),
  finalCost: z.coerce.number().min(0),
  lineItems: z.array(z.record(z.string(), z.any())).max(200).default([]),
  extraCharges: z.array(z.record(z.string(), z.any())).max(100).default([]),
  loadingDetails: z.record(z.string(), z.any()).default({}),
  loadingDate: z.string().nullable().optional(),
  remarks: z.string().nullable().optional(),
}).refine(
  (value) => Boolean(value.salesAccountNo?.trim() || value.brokerAccountNo?.trim()),
  { path: ["salesAccountNo"], message: "A credit sales/payable ledger is required." },
);

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const url = new URL(request.url);

    const params = listQuerySchema.parse({
      countryId: url.searchParams.get("countryId") || undefined,
      countryBranchId: url.searchParams.get("countryBranchId") || undefined,
      cityBranchId: url.searchParams.get("cityBranchId") || undefined,
      status: (url.searchParams.get("status") as any) || undefined,
    });

    authorizeApiScope(session, {
      resource: "purchases",
      action: "read",
      countryId: params.countryId ?? null,
      countryBranchId: params.countryBranchId ?? null,
      cityBranchId: params.cityBranchId ?? null,
    });

    const matchesScope = (row: any) => {
      // A requested filter narrows the session scope; it never replaces it.
      // Country admins retain country-wide access even when their session also
      // contains expanded city assignments. Branch users never inherit country access.
      if (!recordInSessionScope(session, row)) return false;
      const ownEntriesOnly = !session.isSuperAdmin && session.roles.length > 0 &&
        session.roles.every(role => role === "staff_user");
      if (ownEntriesOnly && row.created_by !== session.userId) return false;
      if (params.countryId && String(row.country_id || "") !== params.countryId) return false;
      if (params.countryBranchId && String(row.country_branch_id || "") !== params.countryBranchId) return false;
      if (params.cityBranchId && String(row.city_branch_id || "") !== params.cityBranchId) return false;
      return true;
    };

    const recordsViaPg = await withLocalPg(async (sql) => {
      let rows: any[] = [];
      try {
        rows = await sql`
          select lp.*,
            (select count(*)::int from public.audit_logs al where al.entity_table = 'local_purchases' and al.entity_id = lp.id and al.action = 'local_purchase.correct_posted') as correction_count,
                 c.name as country_name,
                 c.iso3 as country_code,
                 cb.name as branch_name,
                 cb.code as branch_code,
                 city.name as city_branch_name,
                 city.code as city_branch_code,
                 co.name as company_name,
                 dr_acc.account_name as resolved_dr_account_name,
                 dr_acc.account_code as resolved_dr_account_code,
                 cr_acc.account_name as resolved_cr_account_name,
                 cr_acc.ledger_id as resolved_cr_ledger_id,
                 cr_acc.account_code as resolved_cr_account_code,
                 coalesce(pay_agg.posted_paid_amount, 0)::numeric as posted_paid_amount,
                 coalesce(pay_agg.posted_advance_amount, 0)::numeric as posted_advance_amount,
                 coalesce(pay_agg.posted_other_amount, 0)::numeric as posted_other_amount,
                 coalesce(pay_agg.posted_payment_count, 0)::int as posted_payment_count,
                 pay_agg.latest_payment_kind,
                 coalesce(pay_agg.payment_entries, '[]'::jsonb) as payment_entries
          from local_purchases lp
          left join countries c on c.id = lp.country_id
          left join country_branches cb on cb.id = lp.country_branch_id
          left join city_branches city on city.id = lp.city_branch_id
          left join companies co on co.id = lp.company_id
          left join lateral (
            select
              coalesce(rl_l.name, l.name, ea.name, a.name) as account_name,
              coalesce(rl_l.code, l.code, ea.code, a.code) as account_code
            from (select nullif(trim(lp.purchase_account_no), '') as dr_ref) ref
            left join public.roznamcha_lines rl on lp.roznamcha_entry_id is not null and rl.roznamcha_entry_id = lp.roznamcha_entry_id and rl.debit > 0
            left join public.ledgers rl_l on rl_l.id = rl.ledger_id and rl_l.deleted_at is null
            left join public.ledgers l on ref.dr_ref is not null and l.deleted_at is null and (
              l.id::text = ref.dr_ref or l.account_id::text = ref.dr_ref or l.enterprise_account_id::text = ref.dr_ref or l.code = ref.dr_ref
            )
            left join public.enterprise_accounts ea on ref.dr_ref is not null and ea.deleted_at is null and (
              ea.id::text = ref.dr_ref or ea.code = ref.dr_ref
            )
            left join public.accounts a on ref.dr_ref is not null and a.deleted_at is null and (
              a.id::text = ref.dr_ref or a.code = ref.dr_ref
            )
            limit 1
          ) dr_acc on true
          left join lateral (
            select
              coalesce(rl_l.name, l.name, ea.name, a.name) as account_name,
              coalesce(rl_l.id, l.id)::text as ledger_id,
              coalesce(rl_l.code, l.code, ea.code, a.code) as account_code
            from (select coalesce(nullif(trim(lp.sales_account_no), ''), nullif(trim(lp.broker_account_no), '')) as ref_val) ref
            left join public.roznamcha_lines rl on lp.roznamcha_entry_id is not null and rl.roznamcha_entry_id = lp.roznamcha_entry_id and rl.credit > 0
            left join public.ledgers rl_l on rl_l.id = rl.ledger_id and rl_l.deleted_at is null
            left join public.ledgers l on ref.ref_val is not null and l.deleted_at is null and (
              l.id::text = ref.ref_val or l.account_id::text = ref.ref_val or l.enterprise_account_id::text = ref.ref_val or l.code = ref.ref_val
            )
            left join public.enterprise_accounts ea on ref.ref_val is not null and ea.deleted_at is null and (
              ea.id::text = ref.ref_val or ea.code = ref.ref_val
            )
            left join public.accounts a on ref.ref_val is not null and a.deleted_at is null and (
              a.id::text = ref.ref_val or a.code = ref.ref_val
            )
            limit 1
          ) cr_acc on true
          left join lateral (
            select
              coalesce(sum(case when p.status = 'posted' then p.amount else 0 end), 0)::numeric as posted_paid_amount,
              coalesce(sum(case when p.status = 'posted' and p.posted_to_journal = true and p.roznamcha_entry_id is not null and p.debit_ledger_id is not null and p.credit_ledger_id is not null and p.kind = 'advance' then p.amount else 0 end), 0)::numeric as posted_advance_amount,
              coalesce(sum(case when p.status = 'posted' and p.posted_to_journal = true and p.roznamcha_entry_id is not null and p.debit_ledger_id is not null and p.credit_ledger_id is not null and p.kind <> 'advance' then p.amount else 0 end), 0)::numeric as posted_other_amount,
              count(case when p.status = 'posted' then 1 end)::int as posted_payment_count,
              (array_agg(p.kind order by p.entry_date desc, p.created_at desc) filter (where p.status = 'posted'))[1]::text as latest_payment_kind,
              coalesce(
                jsonb_agg(
                  jsonb_build_object(
                    'id', p.id,
                    'kind', p.kind,
                    'entry_date', p.entry_date,
                    'amount', p.amount,
                    'currency_code', p.currency_code,
                    'exchange_rate', p.exchange_rate,
                    'status', p.status,
                    'reference_no', p.reference_no,
                    'narration', p.narration,
                    'roznamcha_entry_id', p.roznamcha_entry_id,
                    'created_at', p.created_at,
                    'debit_ledger_name', dl.name, 'debit_ledger_code', dl.code, 'credit_ledger_name', kl.name, 'credit_ledger_code', kl.code,
                    'branch_serial', pe.branch_transaction_serial_number
                  ) order by p.entry_date desc, p.created_at desc
                ) filter (where p.id is not null),
                '[]'::jsonb
              ) as payment_entries
            from public.purchase_order_payments p
            left join public.ledgers dl on dl.id = p.debit_ledger_id
            left join public.ledgers kl on kl.id = p.credit_ledger_id
            left join public.roznamcha_entries pe on pe.id = p.roznamcha_entry_id
            where p.local_purchase_id = lp.id
              and p.deleted_at is null
              and p.kind != 'booking'
          ) pay_agg on true
          where lp.deleted_at is null
          order by lp.created_at desc;
        `;
      } catch (pgErr) {
        console.warn("[GET /api/erp/purchases/local-purchase] lateral query fallback:", pgErr);
        rows = await sql`
          select lp.*,
            (select count(*)::int from public.audit_logs al where al.entity_table = 'local_purchases' and al.entity_id = lp.id and al.action = 'local_purchase.correct_posted') as correction_count,
                 c.name as country_name,
                 c.iso3 as country_code,
                 cb.name as branch_name,
                 cb.code as branch_code,
                 city.name as city_branch_name,
                 city.code as city_branch_code,
                 co.name as company_name
          from local_purchases lp
          left join countries c on c.id = lp.country_id
          left join country_branches cb on cb.id = lp.country_branch_id
          left join city_branches city on city.id = lp.city_branch_id
          left join companies co on co.id = lp.company_id
          where lp.deleted_at is null
          order by lp.created_at desc;
        `;
      }
      const scopedRows = rows.filter(matchesScope)
        .filter((row: any) => !params.status || String(row.status || "").toLowerCase() === params.status);
      const warehouseStages = await readLocalPurchaseWarehouseStages(sql, scopedRows.map((row) => row.id));
      return scopedRows.map((row: any) => {
          const postingState = deriveLocalPurchasePostingState(row);
          const finalCost = Math.max(0, Number(row.final_cost ?? row.purchase_cost ?? 0) || 0);
          const postedPaid = Math.max(0, Number(row.posted_paid_amount ?? 0) || 0);
          const postedCount = Number(row.posted_payment_count ?? 0) || 0;
          const rawMode = String(row.payment_mode || "Cash").trim();
          const modeLower = rawMode.toLowerCase();
          const statusLower = String(row.status || "").toLowerCase();
          const isPostedStatus = statusLower === "posted" || statusLower === "transferred" || statusLower === "paid";

          // Paid must represent actual posted payments. A bill transfer or credit
          // allocation must not automatically be counted as paid money.
          let actualPaid = 0;
          if (postedCount > 0) {
            actualPaid = Math.min(finalCost, postedPaid);
          } else if (modeLower.includes("credit")) {
            actualPaid = 0;
          } else if (modeLower.includes("advance") || modeLower.includes("invoice") || modeLower.includes("final") || modeLower.includes("remaining")) {
            const advAmt = Math.max(0, Number(row.advance_amount ?? 0) || 0);
            actualPaid = isPostedStatus && advAmt > 0 ? Math.min(finalCost, advAmt) : 0;
          } else if (modeLower.includes("cash") || modeLower.includes("bank") || modeLower.includes("hawala")) {
            actualPaid = isPostedStatus && Boolean(row.roznamcha_entry_id) ? finalCost : 0;
          }

          const balanceAmount = Math.max(0, finalCost - actualPaid);

          const isUuidStr = (v: unknown) =>
            typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim());

          const purchaseAccountName =
            row.resolved_dr_account_name ||
            row.purchase_account_name ||
            "Purchase Inventory";
          const purchaseAccountCode =
            row.resolved_dr_account_code ||
            (!isUuidStr(row.purchase_account_no) && row.purchase_account_no ? String(row.purchase_account_no).trim() : null) ||
            "DR-001";

          const salesAccountName =
            row.resolved_cr_account_name ||
            row.supplier_name ||
            row.sales_account_name ||
            "Local Supplier";
          const rawCrRef = row.sales_account_no || row.broker_account_no;
          const salesAccountCode =
            row.resolved_cr_account_code ||
            (!isUuidStr(rawCrRef) && rawCrRef ? String(rawCrRef).trim() : null) ||
            "CR-101";

          const wh = warehouseStages.get(row.id);
          return {
            ...row,
            warehouse_transfer_status: wh ? wh.state : row.warehouse_transfer_status,
            warehouse_transferred_at: wh ? wh.completed_at : row.warehouse_transferred_at,
            purchase_account_name: purchaseAccountName,
            purchase_account_code: purchaseAccountCode,
            sales_account_name: salesAccountName,
            sales_account_code: salesAccountCode,
            paid_amount: actualPaid,
            balance_amount: balanceAmount,
            accounting_status: postingState.visualStatus,
            accounting_status_label: postingState.label,
            accounting_status_reason: postingState.reason,
          };
        });
    });

    if (recordsViaPg === null) {
      const supabase = createSupabaseAdminClient();
      let queryBuilder = (supabase as any).from("local_purchases")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      if (params.status) {
        queryBuilder = queryBuilder.eq("status", params.status);
      }
      if (params.countryId) {
        queryBuilder = queryBuilder.eq("country_id", params.countryId);
      }
      if (params.countryBranchId) {
        queryBuilder = queryBuilder.eq("country_branch_id", params.countryBranchId);
      }
      if (params.cityBranchId) {
        queryBuilder = queryBuilder.eq("city_branch_id", params.cityBranchId);
      }

      const { data: fallbackRecords, error } = await queryBuilder;
      if (error) throw error;
      return NextResponse.json({
        ok: true,
        data: {
          purchases: (fallbackRecords ?? []).filter(matchesScope).map((row: any) => {
            const postingState = deriveLocalPurchasePostingState(row);
            return {
              ...row,
              accounting_status: postingState.visualStatus,
              accounting_status_label: postingState.label,
              accounting_status_reason: postingState.reason,
            };
          })
        }
      });
    }

    return NextResponse.json({
      ok: true,
      data: { purchases: recordsViaPg }
    });
  } catch (err: any) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = await request.json();
    const payload = localPurchaseCreateSchema.parse(body);

    authorizeApiScope(session, {
      resource: "purchases",
      action: "create",
      countryId: payload.countryId,
      countryBranchId: payload.countryBranchId,
      cityBranchId: payload.cityBranchId ?? null,
    });
    // Business transaction — reject shipping/clearing/agent branches passed directly.
    await assertBusinessCityBranch(payload.cityBranchId ?? null);

    // The purchase belongs to the legal company the branch operates under (Company Master:
    // city_branches.company_id → country_branches.company_id). The screen used to fall back to
    // "the first company in the list", silently booking purchases under an unrelated company.
    const branchCompany = (await withLocalPg(async (sql) => {
      const r = (await sql`
        SELECT coalesce(cb.company_id, mb.company_id) AS company_id
        FROM public.country_branches mb
        LEFT JOIN public.city_branches cb ON cb.id = ${payload.cityBranchId ?? null}::uuid
        WHERE mb.id = ${payload.countryBranchId}::uuid
      `) as any[];
      return (r[0]?.company_id as string | null) ?? null;
    })) ?? null;
    if (!branchCompany) {
      throw new ApiClientError(
        "This branch is not linked to a legal company. Link it in Company Setup (Internal / Branch Company) before recording a local purchase.",
        { status: 422, code: "BRANCH_COMPANY_MISSING" }
      );
    }
    if (payload.companyId && payload.companyId !== branchCompany) {
      throw new ApiClientError("The selected company is not the legal company of this branch.", { status: 422, code: "COMPANY_BRANCH_MISMATCH" });
    }
    payload.companyId = branchCompany;

    const insertedViaPg = await withLocalPg(async (sql) => {
      const rows = await sql`
        insert into public.local_purchases (
          company_id, country_id, country_branch_id, city_branch_id,
          goods_id, purchase_account_no, sales_account_no, broker_account_no, contract_no,
          brand, size, chassis_code, lot_no, goods_name, supplier_name,
          payment_mode, shipping_mode, origin_country_id, origin_country_name,
          advance_percentage, advance_amount, remaining_balance,
          warehouse_name, warehouse_id, supplier_person_id, warehouse_plot_no,
          transfer_date, truck_no, driver_name, quantity_name,
          quantity_kgs, total_gross_weight, empty_kgs, net_weight, divide_kgs, numbers,
          rate_type, purchase_rate, purchase_currency, exchange_rate, local_currency,
          purchase_cost, apply_tax, tax_type, tax_percentage, tax_amount, final_cost,
          line_items, extra_charges, loading_details, loading_date, remarks,
          status, created_by
        ) values (
          ${branchCompany}, ${payload.countryId}, ${payload.countryBranchId},
          ${payload.cityBranchId || null}, ${payload.goodsId || null},
          ${payload.purchaseAccountNo || null}, ${payload.salesAccountNo || null},
          ${payload.brokerAccountNo || null}, ${payload.contractNo || null}, ${payload.brand || null},
          ${payload.size || null}, ${payload.chassisCode || null}, ${payload.lotNo || null},
          ${payload.goodsName}, ${payload.supplierName || null},
          ${payload.paymentMode || "Cash"}, ${payload.shippingMode || "Local Market"},
          ${payload.originCountryId || null}, ${payload.originCountryName || "Local"},
          ${payload.advancePercentage || 0}, ${payload.advanceAmount || 0},
          ${payload.remainingBalance || 0}, ${payload.warehouseName || null},
          ${payload.warehouseId || null}, ${payload.supplierPersonId || null},
          ${payload.warehousePlotNo || null}, ${payload.transferDate || null},
          ${payload.truckNo || null}, ${payload.driverName || null}, ${payload.quantityName},
          ${payload.quantityKgs}, ${payload.totalGrossWeight}, ${payload.emptyKgs},
          ${payload.netWeight}, ${payload.divideKgs}, ${payload.numbers},
          ${payload.rateType}, ${payload.purchaseRate}, ${payload.purchaseCurrency},
          ${payload.exchangeRate}, ${payload.localCurrency}, ${payload.purchaseCost},
          ${payload.applyTax || "No"}, ${payload.taxType || "VAT"},
          ${payload.taxPercentage || 0}, ${payload.taxAmount || 0}, ${payload.finalCost},
          ${sql.json(payload.lineItems as any)}, ${sql.json(payload.extraCharges as any)}, ${sql.json(payload.loadingDetails as any)},
          ${payload.loadingDate || null}, ${payload.remarks || null},
          'draft', ${session.userId}
        )
        returning *
      `;
      return rows[0] ?? null;
    });

    let inserted = insertedViaPg;
    if (!inserted) {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await (supabase as any).from("local_purchases").insert({
        company_id: payload.companyId, country_id: payload.countryId,
        country_branch_id: payload.countryBranchId, city_branch_id: payload.cityBranchId || null,
        goods_id: payload.goodsId || null, purchase_account_no: payload.purchaseAccountNo || null,
        sales_account_no: payload.salesAccountNo || null, broker_account_no: payload.brokerAccountNo || null,
        contract_no: payload.contractNo || null,
        brand: payload.brand || null, size: payload.size || null, chassis_code: payload.chassisCode || null,
        lot_no: payload.lotNo || null, goods_name: payload.goodsName, supplier_name: payload.supplierName || null,
        payment_mode: payload.paymentMode || "Cash", shipping_mode: payload.shippingMode || "Local Market",
        origin_country_id: payload.originCountryId || null, origin_country_name: payload.originCountryName || "Local",
        advance_percentage: payload.advancePercentage || 0, advance_amount: payload.advanceAmount || 0,
        remaining_balance: payload.remainingBalance || 0, warehouse_name: payload.warehouseName || null,
        warehouse_id: payload.warehouseId || null, supplier_person_id: payload.supplierPersonId || null,
        warehouse_plot_no: payload.warehousePlotNo || null, transfer_date: payload.transferDate || null,
        truck_no: payload.truckNo || null, driver_name: payload.driverName || null,
        quantity_name: payload.quantityName, quantity_kgs: payload.quantityKgs,
        total_gross_weight: payload.totalGrossWeight, empty_kgs: payload.emptyKgs,
        net_weight: payload.netWeight, divide_kgs: payload.divideKgs, numbers: payload.numbers,
        rate_type: payload.rateType, purchase_rate: payload.purchaseRate,
        purchase_currency: payload.purchaseCurrency, exchange_rate: payload.exchangeRate,
        local_currency: payload.localCurrency, purchase_cost: payload.purchaseCost,
        apply_tax: payload.applyTax || "No", tax_type: payload.taxType || "VAT",
        tax_percentage: payload.taxPercentage || 0, tax_amount: payload.taxAmount || 0,
        final_cost: payload.finalCost,
        line_items: payload.lineItems, extra_charges: payload.extraCharges, loading_details: payload.loadingDetails,
        loading_date: payload.loadingDate || null, remarks: payload.remarks || null,
        status: "draft", created_by: session.userId,
      }).select().single();
      if (error) throw error;
      inserted = data;
    }

    if (!inserted) throw new Error("Failed to insert local purchase record");

    // Synchronous 5-language database storage across dedicated tables
    try {
      const { syncRecordTranslations } = await import("@/lib/i18n/record-translation-sync");
      await syncRecordTranslations({
        table: "local_purchases",
        recordId: inserted.id,
        record: inserted,
      });
    } catch (i18nErr) {
      console.warn("Multilingual sync notice:", i18nErr);
    }

    return NextResponse.json({
      ok: true,
      data: { purchase: inserted }
    });
  } catch (err: any) {
    return handleApiError(err);
  }
}

const localGoodsReceiptSchema = z.object({
  purchaseId: z.string().uuid(),
  receiptType: z.enum(["warehouse", "loading", "export"]),
  status: z.string().min(1),
  details: z.record(z.string(), z.any()).default({}),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const payload = localGoodsReceiptSchema.parse(await request.json());

    let purchase = await withLocalPg(async (sql) => {
      const rows = await sql`
        select id, country_id, country_branch_id, city_branch_id
        from local_purchases
        where id = ${payload.purchaseId}
          and deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });

    if (!purchase) {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await (supabase as any).from("local_purchases")
        .select("id,country_id,country_branch_id,city_branch_id")
        .eq("id", payload.purchaseId)
        .is("deleted_at", null)
        .single();
      if (error) throw error;
      if (!data) throw new Error("Local purchase record not found");
      purchase = data;
    }

    if (!purchase) throw new Error("Local purchase record not found");

    authorizeApiScope(session, {
      resource: "purchases",
      action: "update",
      countryId: purchase.country_id ?? null,
      countryBranchId: purchase.country_branch_id ?? null,
      cityBranchId: purchase.city_branch_id ?? null,
    });

    const now = new Date().toISOString();
    const updated = await withLocalPg(async (sql) => {
      const rows = await sql`
        update local_purchases set
          goods_receipt_type   = ${payload.receiptType},
          goods_receipt_status = ${payload.status},
          goods_receipt_details = ${JSON.stringify(payload.details)}::jsonb,
          goods_received_at    = ${now},
          updated_at           = ${now}
        where id = ${payload.purchaseId}
        returning *
      `;
      return rows[0] ?? null;
    });

    if (!updated) {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await (supabase as any).from("local_purchases")
        .update({
          goods_receipt_type: payload.receiptType,
          goods_receipt_status: payload.status,
          goods_receipt_details: payload.details,
          goods_received_at: now,
          updated_at: now,
        })
        .eq("id", payload.purchaseId)
        .select()
        .single();
      if (error) throw error;
      return NextResponse.json({ ok: true, data: { purchase: data } });
    }

    return NextResponse.json({ ok: true, data: { purchase: updated } });
  } catch (err: any) {
    return handleApiError(err);
  }
}

/** DELETE ?id= — only an untouched draft is removed; anything with money, lots, loading or transfers needs a reversal. */
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const id = z.string().uuid().parse(new URL(request.url).searchParams.get("id"));
    const row = await withLocalPg(async (sql) => {
      const rows = await sql`select id, country_id, country_branch_id, city_branch_id, status from local_purchases where id = ${id}::uuid and deleted_at is null limit 1`;
      return rows[0] ?? null;
    });
    if (!row) throw new ApiClientError("Local purchase record not found", { status: 404, code: "NOT_FOUND" });
    authorizeApiScope(session, { resource: "purchases", action: "delete", countryId: row.country_id ?? null, countryBranchId: row.country_branch_id ?? null, cityBranchId: row.city_branch_id ?? null });
    const impact = await withLocalPg((sql) => loadLocalPurchaseDeleteImpact(sql, id));
    const loadingFirst = isLocalPurchaseLoadingFirstEnabled();
    const blockers = impact ? localPurchaseDeleteBlockers(impact, { loadingFirst }) : ["not_draft"];
    if (blockers.length) {
      throw new ApiClientError(t(session.preferredLanguage, "lp.delete_blocked_linked", "This Local Purchase is posted or has linked payments, lots, loading or transfers and cannot be deleted. Cancel it with a reversal instead."),
        { status: 409, code: "LOCAL_PURCHASE_CANCELLATION_REQUIRED", details: { blockers, impact } });
    }
    const now = new Date().toISOString();
    await withLocalPg(async (sql) => { await sql`update local_purchases set deleted_at = ${now}, updated_at = ${now} where id = ${id}::uuid and deleted_at is null and (status = 'draft' or (${loadingFirst}::boolean and status = 'accepted' and roznamcha_entry_id is null and journal_entry_id is null))`; });
    await writeAuditLog({ action: "delete", entityTable: "local_purchases", entityId: id, before: row, after: { deleted_at: now }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    return NextResponse.json({ ok: true, data: { success: true, deletedId: id } });
  } catch (err: any) {
    return handleApiError(err);
  }
}
