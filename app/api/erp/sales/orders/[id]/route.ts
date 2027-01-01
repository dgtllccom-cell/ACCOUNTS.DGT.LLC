import { NextRequest, NextResponse } from "next/server";
import { releaseForOrder, reserveForOrder } from "@/lib/sales/managed-lot-sales";
import { changesSalesBookingContent, isSalesBookingEditLocked } from "@/lib/sales/booking-edit-state";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";
import { changedFields } from "@/lib/audit/edit-history-service";
import { z } from "zod";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { canViewSalesFx, redactSalesFx } from "@/lib/sales/fx-visibility";
import { t } from "@/lib/i18n/ui";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { canRepairMissingLocalSalesScope, canFillMissingCityBranch } from "@/lib/sales/ledger-scope";
import { assertFinancialAccess } from "@/lib/permissions/middleware";
import { authorizeApiScope, authorizeApiScopeEither } from "@/lib/api/scope-middleware";
import { createApiSupabaseClient, requireSupabaseData, writeAuditLog } from "@/lib/api/supabase";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { supportedLanguageSchema } from "@/lib/api/erp-validation";
import { saveVerifiedEnterpriseRecordTranslations } from "@/lib/services/enterprise-multilingual-service";
import { salesOrderTranslationFields } from "@/lib/i18n/sales-order-translations";
import { assertBookingCurrency, assertConfiguredSalesSettlement, assertSalesWithinStock, resolveSalesCountryCurrency } from "@/lib/sales/booking-rules";
import { trustedTranslationMap } from "@/lib/i18n/localize-records";
import { getDbUrl, withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { loadSalesDeleteImpact, salesDeleteBlockers } from "@/lib/sales/booking-delete-guard";
import { readSalesTransferProof, readSalesTransferReceipts } from "@/lib/sales/sales-transfer-proof";
import { readSalesInvoiceBuyer } from "@/lib/sales/invoice-buyer";
import { readSalesTransferContext } from "@/lib/sales/sales-transfer-context";
import { canEditPostedSalesBooking, isPostedEditCandidate, postedEditWindowOpen, mergePostedFormData, paymentStateAfterEdit, postedEditBlockers } from "@/lib/sales/posted-booking-edit";
import { postSalesBookingAdjustment } from "@/lib/services/sales-booking-adjustment";

const paramsSchema = z.object({
  id: uuidSchema
});

const POSTED_EDIT_FALLBACK: Record<string, string> = {
  ACCOUNT: "The customer or sales account of a posted bill cannot be changed here. Cancel it with a reversal and enter a new bill.",
  SCOPE: "The country or branch of a posted bill cannot be changed here.",
  CURRENCY: "The currency of a posted bill cannot be changed here.",
  NUMBER: "The original bill number cannot be changed.",
  STOCK: "The goods, quantity or stock source of a posted bill cannot be changed here, because its stock has already moved. Cancel it with a reversal and enter a new bill.",
  PAID_ABOVE_TOTAL: "The new total is below what has already been received. Use the settlement correction first.",
};

const salesOrderUpdateSchema = z.object({
  // A Main-branch / country-level bill has no city branch (null); null means "no such level", never a validation error.
  countryId: uuidSchema.optional().nullable(),
  countryBranchId: uuidSchema.optional().nullable(),
  cityBranchId: uuidSchema.optional().nullable(),
  destCountryId: uuidSchema.optional().nullable(),
  destCountryBranchId: uuidSchema.optional().nullable(),
  destCityBranchId: uuidSchema.optional().nullable(),
  customerAccountId: uuidSchema.optional().nullable(),
  customerLedgerId: uuidSchema.optional().nullable(),
  purchaseOrderId: uuidSchema.optional().nullable(),
  salesOrderNo: z.string().optional(),
  salesContractNo: z.string().optional().nullable(),
  orderDate: z.string().date().optional(),
  customerName: z.string().optional().nullable(),
  accountNumber: z.string().optional().nullable(),
  manualReferenceNumber: z.string().optional().nullable(),
  customerNumber: z.string().optional().nullable(),
  productSummary: z.string().optional().nullable(),
  quantity: z.number().optional(),
  totalWeight: z.number().optional(),
  currencyCode: z.string().optional(),
  exchangeRate: z.number().optional(),
  orderTotal: z.number().optional(),
  totalGoodsOriginal: z.number().optional(),
  totalGoodsLocal: z.number().optional(),
  totalGoodsUsd: z.number().optional(),
  paidAmount: z.number().optional(),
  remainingAmount: z.number().optional(),
  salesStatus: z.string().optional(),
  paymentStatus: z.string().optional(),
  deliveryStatus: z.string().optional(),
  workflowState: z.unknown().optional(),
  formData: z.unknown().optional(),
  originalLanguage: supportedLanguageSchema.optional(),
  translations: z.record(z.string(), z.record(supportedLanguageSchema, z.string().trim())).optional()
});

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);

    const transferView = request.nextUrl.searchParams.get("transfer") === "1";
    const invoiceBuyerView = request.nextUrl.searchParams.get("invoiceBuyer") === "1";
    if (transferView) assertFinancialAccess(session);
    const supabase = await createApiSupabaseClient();
    const direct = transferView || invoiceBuyerView ? await withLocalPg(async sql => {
      const rows = await sql`select * from public.sales_orders where id = ${params.id}::uuid and deleted_at is null limit 1`;
      return rows[0] || null;
    }) : null;
    const row = direct ?? await requireSupabaseData(
      supabase
        .from("sales_orders")
        .select("*")
        .eq("id", params.id)
        .is("deleted_at", null)
        .maybeSingle()
    );

    if (!row) {
      return NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, "so.not_found", "Sales order not found") } }, { status: 404 });
    }

    // Dual-scope: a Country Sale is visible to its source (selling) branch OR its
    // destination (owning) branch — mirrors purchase_orders' authorizeApiScopeEither.
    if (transferView) authorizeApiScope(session, {
      resource: "sales", action: "read", countryId: (row as any).country_id,
      countryBranchId: (row as any).country_branch_id, cityBranchId: (row as any).city_branch_id,
    });
    else authorizeApiScopeEither(session, {
      resource: "sales",
      action: "read",
      source: {
        countryId: (row as any).country_id,
        countryBranchId: (row as any).country_branch_id,
        cityBranchId: (row as any).city_branch_id
      },
      destination: {
        countryId: (row as any).dest_country_id ?? null,
        countryBranchId: (row as any).dest_country_branch_id ?? null,
        cityBranchId: (row as any).dest_city_branch_id ?? null
      }
    });

    if (transferView && request.nextUrl.searchParams.get("source") === "local" && !isLocalSalesFormData((row as any).form_data)) {
      throw new ApiClientError("Local sales order not found.", { status: 404, code: "LOCAL_SALES_ORDER_NOT_FOUND" });
    }

    if (invoiceBuyerView) {
      type BuyerForm = { customerCompanyId?: unknown };
      const order = row as { customer_account_id?: string; form_data?: BuyerForm & { form?: BuyerForm } };
      const form = order.form_data?.form ?? order.form_data;
      return apiOk({ buyer: await readSalesInvoiceBuyer(order.customer_account_id, form?.customerCompanyId) });
    }

    // record_translations sits over per-language base tables with RLS gated on
    // auth.uid()/is_super_admin(), always NULL under this app's temp-session bootstrap —
    // the Supabase admin client silently returns zero rows here (same root cause fixed in
    // lib/services/ledger-report-service.ts). Try direct Postgres first.
    const viaPg = await withLocalPg(async (sql) => sql`
      select field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source::text as source, corrected_by
      from public.record_translations
      where record_table = 'sales_orders' and record_id = ${params.id}::uuid and deleted_at is null
    `);
    let translationRows: any[] | null = viaPg;
    if (!translationRows) {
      const admin = createSupabaseAdminClient() as any;
      const { data } = await admin.from("record_translations")
        .select("field_name, original_text, english_text, urdu_text, arabic_text, persian_text, pashto_text, translation_status, translated_by_engine, source, corrected_by")
        .eq("record_table", "sales_orders").eq("record_id", params.id).is("deleted_at", null);
      translationRows = data;
    }
    // The transfer page waits for these; the proof (and its receipts) and the context do not depend on each other, so read them together.
    const [transferProof, transferContext] = transferView
      ? await Promise.all([readSalesTransferProof(row as any), readSalesTransferContext(params.id, (row as any).form_data)])
      : [undefined, undefined];
    const transferReceiptSummary = transferProof ? await readSalesTransferReceipts(params.id, transferProof.journalId, String((row as any).currency_code || "")) : undefined;
    return apiOk({ ...(transferView ? { transferProof } : {}), order: redactSalesFx({ ...(row as any), ...(transferReceiptSummary ? { transferReceiptSummary } : {}), ...(transferContext ?? {}), translations: Object.fromEntries((translationRows || []).map((item: any) => [item.field_name, trustedTranslationMap("sales_orders", item.field_name, item.original_text, item)])) }, canViewSalesFx(session)) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);
    const body = salesOrderUpdateSchema.parse(await request.json());

    const supabase = (await createApiSupabaseClient()) as any;
    const viaPgBefore = getDbUrl()
      ? await withReadPg(async (sql) => {
          const rows = await sql`select * from public.sales_orders where id = ${params.id} and deleted_at is null limit 1`;
          return rows?.[0] ?? null;
        })
      : null;
    const before = (viaPgBefore
      ? viaPgBefore
      : await requireSupabaseData(
          supabase
            .from("sales_orders")
            .select("*")
            .eq("id", params.id)
            .is("deleted_at", null)
            .maybeSingle()
        )) as any;

    if (!before) {
      return NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, "so.not_found", "Sales order not found") } }, { status: 404 });
    }

    // A posted bill may be edited by an authorised editor: the amount difference is posted as an adjustment (below).
    const postedEdit = changesSalesBookingContent(body as Record<string, unknown>) && isPostedEditCandidate(before)
      && canEditPostedSalesBooking({ isSuperAdmin: session.isSuperAdmin, roles: (session as any).roles });
    if (postedEdit && !postedEditWindowOpen({ isSuperAdmin: session.isSuperAdmin, roles: (session as any).roles }, before as any)) {
      throw new ApiClientError(t(session.preferredLanguage, "so.posted_edit_window" as any, "A country admin can edit a posted bill only within 2 days of posting. Ask an admin."),
        { status: 403, code: "SALES_POSTED_EDIT_WINDOW_CLOSED" });
    }
    if (postedEdit) {
      const blockers = postedEditBlockers(before, body as Record<string, unknown>);
      if (blockers.length) {
        throw new ApiClientError(t(session.preferredLanguage, `so.posted_edit_${blockers[0].toLowerCase()}` as any, POSTED_EDIT_FALLBACK[blockers[0]]),
          { status: 409, code: "SALES_POSTED_EDIT_BLOCKED", details: { blockers } });
      }
    }

    // Sales Order becomes read-only after transfer
    const currentStatus = String((before as any).sales_status || "").toLowerCase();
    if (!postedEdit && (currentStatus === "transferred" || currentStatus === "finalized" || currentStatus === "completed")) {
      return NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, "so.already_transferred_readonly", "This Sales Order has already been transferred and is read-only.") } }, { status: 400 });
    }

    // A posted, paid or in-transfer booking keeps its goods, amounts, accounts, number and branch (PR #237/#238): only
    // status moves are allowed, so the ledger and the booking can never disagree.
    if (!postedEdit && changesSalesBookingContent(body as Record<string, unknown>) && isSalesBookingEditLocked(before)) {
      throw new ApiClientError(t(session.preferredLanguage, "so.already_transferred_readonly", "This Sales Order is read-only."),
        { status: 409, code: "SALES_BOOKING_EDIT_LOCKED" });
    }
    // A saved booking keeps its original number and its issuing country / branches.
    if (body.salesOrderNo && (before as any).sales_order_no && body.salesOrderNo !== (before as any).sales_order_no) {
      throw new ApiClientError(t(session.preferredLanguage, "so.bill_number_immutable", "The original sales booking number cannot be changed."), { status: 400, code: "SALES_BILL_NUMBER_IMMUTABLE" });
    }
    const sameScope = (incoming: unknown, saved: unknown) => incoming === undefined || (incoming || null) === (saved || null);
    let repairsMissingLocalScope = false;
    // True when only the city branch was missing (country and country branch already saved) and it is being filled once.
    let fillsMissingCityBranchOnly = false;
    if (!sameScope(body.countryId, before.country_id) || !sameScope(body.countryBranchId, before.country_branch_id)
      || !sameScope(body.cityBranchId, before.city_branch_id)) {
      // Legacy Local Sales from a global login could be saved with all three location levels absent.
      // Fill the missing scope only for the same two active Business accounts in a still-unposted draft.
      // Never move an assigned booking or accept a different account as proof of its original location.
      const savedForm = before.form_data?.form;
      const incomingForm = (body.formData as any)?.form;
      const debit = uuidSchema.safeParse(before.customer_account_id);
      const credit = uuidSchema.safeParse(savedForm?.salesAccountId);
      if (canRepairMissingLocalSalesScope(session.isSuperAdmin, before)
        && body.countryId && body.countryBranchId && body.cityBranchId
        && debit.success && credit.success && debit.data !== credit.data
        && body.customerAccountId === debit.data && incomingForm?.customerAccountId === debit.data
        && incomingForm?.salesAccountId === credit.data && isLocalSalesFormData(body.formData)) {
        // Narrowed above; copied so the closure below sees plain strings, not string | undefined.
        const { countryId: repairCountryId, countryBranchId: repairCountryBranchId, cityBranchId: repairCityBranchId } = body;
        const verified = await withLocalPg(async sql => {
          const rows = await sql`
            select count(distinct ea.id)::int as matches
            from public.enterprise_accounts ea
            join public.ledgers l on l.enterprise_account_id = ea.id
            join public.city_branches cb on cb.id = ${repairCityBranchId}::uuid
            where ea.id in (${debit.data}::uuid, ${credit.data}::uuid)
              and ea.deleted_at is null and lower(ea.status::text) = 'active'
              and coalesce(ea.operational_domain, 'business') in ('business', 'both')
              and ea.country_id = ${repairCountryId}::uuid
              and ea.country_branch_id = ${repairCountryBranchId}::uuid
              and ea.city_branch_id = ${repairCityBranchId}::uuid
              and l.deleted_at is null and l.is_active
              and (l.country_id is null or l.country_id = ea.country_id)
              and (l.country_branch_id is null or l.country_branch_id = ea.country_branch_id)
              and (l.city_branch_id is null or l.city_branch_id = ea.city_branch_id)
              and cb.deleted_at is null and cb.is_business_branch is distinct from false
              and cb.country_id = ea.country_id and cb.country_branch_id = ea.country_branch_id
              and not exists (select 1 from public.sales_order_payments p where p.sales_order_id = ${params.id}::uuid)
              and not exists (select 1 from public.roznamcha_entries r where r.source_module = 'sales'
                and r.source_transaction_id = ${params.id}::uuid and r.deleted_at is null)
          `;
          return Number(rows[0]?.matches) === 2;
        });
        repairsMissingLocalScope = verified === true;
      }
      if (!repairsMissingLocalScope && canFillMissingCityBranch(before, body) && body.cityBranchId) {
        const fillCityBranchId = body.cityBranchId;
        const belongs = await withLocalPg(async sql => {
          const rows = await sql`
            select 1 from public.city_branches cb
            where cb.id = ${fillCityBranchId}::uuid and cb.deleted_at is null and cb.is_business_branch is distinct from false
              and cb.country_id = ${before.country_id}::uuid and cb.country_branch_id = ${before.country_branch_id}::uuid
          `;
          return rows.length === 1;
        });
        repairsMissingLocalScope = belongs === true;
        fillsMissingCityBranchOnly = repairsMissingLocalScope;
      }
      if (!repairsMissingLocalScope) {
        throw new ApiClientError(t(session.preferredLanguage, "so.bill_scope_immutable", "The issuing country and branches cannot be changed on an existing sales booking."), {
          status: 400, code: "SALES_BILL_SCOPE_IMMUTABLE"
        });
      }
    }

    authorizeApiScope(session, {
      resource: "sales",
      action: "update",
      countryId: (before as any).country_id,
      countryBranchId: (before as any).country_branch_id,
      cityBranchId: (before as any).city_branch_id
    });

    const configuredCurrencies = (body.formData as any)?.form?.bookingCurrencyConfigured === true;
    let settlementCurrency: string | undefined;
    if (configuredCurrencies) {
      if (!postedEdit && (["posted", "transferred"].includes(String(before.ledger_posting_status ?? "").toLowerCase())
        || Number(before.paid_amount) > 0 || before.form_data?.workflow?.transferClaimAt)) {
        throw new ApiClientError(t(session.preferredLanguage, "so.already_transferred_readonly", "This Sales Order is read-only."),
          { status: 409, code: "SALES_BOOKING_EDIT_LOCKED" });
      }
      settlementCurrency = await resolveSalesCountryCurrency(createSupabaseAdminClient(), body.countryId ?? before.country_id, before.currency_name || before.currency_code);
      assertConfiguredSalesSettlement(body.formData, settlementCurrency!);
      if (postedEdit && String(settlementCurrency).toUpperCase() !== String(before.currency_code ?? "").toUpperCase()) {
        throw new ApiClientError(t(session.preferredLanguage, "so.posted_edit_currency" as any, POSTED_EDIT_FALLBACK.CURRENCY), { status: 409, code: "SALES_POSTED_EDIT_BLOCKED", details: { blockers: ["CURRENCY"] } });
      }
    }

    if ((body as any).formData) {
      assertBookingCurrency((body as any).formData);
      await assertSalesWithinStock(session, (body as any).formData, { excludeOrderId: params.id });
    }

    const patch: Record<string, any> = {
      updated_at: new Date().toISOString()
    };

    if (body.countryId !== undefined) patch.country_id = body.countryId;
    if (body.countryBranchId !== undefined) patch.country_branch_id = body.countryBranchId;
    if (body.cityBranchId !== undefined) patch.city_branch_id = body.cityBranchId;
    if (body.destCountryId !== undefined) patch.dest_country_id = body.destCountryId;
    if (body.destCountryBranchId !== undefined) patch.dest_country_branch_id = body.destCountryBranchId;
    if (body.destCityBranchId !== undefined) patch.dest_city_branch_id = body.destCityBranchId;
    if (body.customerAccountId !== undefined) patch.customer_account_id = body.customerAccountId;
    if (body.customerLedgerId !== undefined) patch.customer_ledger_id = body.customerLedgerId;
    if (body.purchaseOrderId !== undefined) patch.purchase_order_id = body.purchaseOrderId;
    if (body.salesOrderNo !== undefined) patch.sales_order_no = body.salesOrderNo;
    if (body.salesContractNo !== undefined) patch.sales_contract_no = body.salesContractNo;
    if (body.orderDate !== undefined) patch.order_date = body.orderDate;
    if (body.customerName !== undefined) patch.customer_name = body.customerName;
    if (body.accountNumber !== undefined) patch.account_number = body.accountNumber;
    if (body.manualReferenceNumber !== undefined) patch.manual_reference_number = body.manualReferenceNumber;
    if (body.customerNumber !== undefined) patch.customer_number = body.customerNumber;
    if (body.productSummary !== undefined) patch.product_summary = body.productSummary;
    if (body.quantity !== undefined) patch.quantity = body.quantity;
    if (body.totalWeight !== undefined) patch.total_weight = body.totalWeight;
    if (configuredCurrencies) {
      patch.currency_code = settlementCurrency;
      patch.currency_name = settlementCurrency;
      if (body.currencyCode !== undefined) patch.original_currency_code = body.currencyCode;
      if (body.orderTotal !== undefined || body.totalGoodsLocal !== undefined) {
        patch.base_currency_amount = body.totalGoodsLocal ?? body.orderTotal;
      }
    } else if (body.currencyCode !== undefined) patch.currency_code = body.currencyCode;
    if (body.exchangeRate !== undefined) patch.exchange_rate = body.exchangeRate;
    if (body.orderTotal !== undefined) patch.order_total = body.orderTotal;
    if (body.totalGoodsOriginal !== undefined) patch.total_goods_original = body.totalGoodsOriginal;
    if (body.totalGoodsLocal !== undefined) patch.total_goods_local = body.totalGoodsLocal;
    if (body.totalGoodsUsd !== undefined) patch.total_goods_usd = body.totalGoodsUsd;
    if (body.paidAmount !== undefined) patch.paid_amount = body.paidAmount;
    if (body.remainingAmount !== undefined) patch.remaining_amount = body.remainingAmount;
    
    if (body.salesStatus !== undefined) {
      patch.sales_status = body.salesStatus;
      
      const targetStatus = String(body.salesStatus).toLowerCase();
      if (targetStatus === "transferred" || targetStatus === "finalized" || targetStatus === "completed") {
        patch.sales_status = "Transferred";
        patch.transfer_date = new Date().toISOString().slice(0, 10);
        patch.transfer_user = session.fullName || session.email || "Admin User";
        
        // Generate transfer serial number
        try {
          const admin = createSupabaseAdminClient() as any;
          const { data: generatedSerial } = await admin.rpc("next_transaction_serial", {
            p_scope_type: "transfer",
            p_scope_key: (before as any).country_id || "global",
            p_prefix: "TR"
          });
          patch.transfer_serial_number = generatedSerial || `TR-${Math.floor(100000 + Math.random() * 900000)}`;
        } catch (serialErr) {
          console.error("Non-fatal: Failed to generate transfer serial number:", serialErr);
          patch.transfer_serial_number = `TR-${Math.floor(100000 + Math.random() * 900000)}`;
        }

        // NOTE: this handler used to also silently auto-post a legacy journal_entries/
        // journal_lines pair here (on the ALREADY-double-converted orderTotal*exchangeRate,
        // via the legacy `accounts` table, with no idempotency guard — so a repeated PATCH
        // with salesStatus:"transferred" could post it more than once). That duplicated the
        // single authoritative posting the dedicated POST /api/erp/sales/orders/[id]/transfer
        // route already makes to roznamcha_entries/roznamcha_lines (confirmed unreachable
        // from the current Sales Order wizard, which always calls the dedicated /transfer
        // route instead of PATCHing salesStatus directly) — removed rather than fixed in
        // place, per "do not create duplicate accounting flows". This block now only updates
        // the order's own status fields; it posts nothing.
      }
    }
    
    if (body.paymentStatus !== undefined) patch.payment_status = body.paymentStatus;
    if (body.deliveryStatus !== undefined) patch.delivery_status = body.deliveryStatus;
    
    if (body.workflowState !== undefined) {
      patch.workflow_state = {
        ...(before.workflow_state || {}),
        ...(typeof body.workflowState === "object" && body.workflowState !== null ? body.workflowState : {})
      };
    }
    
    if (body.formData !== undefined) {
      patch.form_data = {
        ...(before.form_data || {}),
        ...(typeof body.formData === "object" && body.formData !== null ? body.formData : {})
      };
    }

    // Keep the stock reservation in step with the committed goods lines BEFORE saving the new form data, so a
    // line that cannot be reserved (not enough available quantity) rejects the save instead of overselling.
    if (postedEdit) {
      // Status, payment and transfer evidence stay exactly as posted; only the money below is recomputed.
      for (const key of ["sales_status", "transfer_date", "transfer_user", "transfer_serial_number", "payment_status", "delivery_status", "workflow_state", "paid_amount", "remaining_amount", "customer_account_id", "customer_ledger_id"]) delete patch[key];
      patch.form_data = mergePostedFormData((before as any).form_data, body.formData as any);
      const newTotal = body.orderTotal === undefined ? Number(before.order_total) : Number(body.orderTotal);
      const state = paymentStateAfterEdit(newTotal, Number(before.paid_amount || 0));
      patch.remaining_amount = state.remaining;
      patch.payment_status = state.status;
      patch.is_edited_since_transfer = true;
    }
    if (!postedEdit && patch.form_data !== undefined && Array.isArray((patch.form_data as any)?.goodsEntries)) {
      await reserveForOrder({
        salesOrderId: params.id,
        salesOrderNo: (patch.sales_order_no as string | undefined) ?? (before as any).sales_order_no ?? null,
        formData: patch.form_data,
        previousFormData: (before as any).form_data,
        countryId: (patch.country_id as string | undefined) ?? (before as any).country_id ?? null,
        userId: session.userId,
      });
    }

    // Direct-pg fast path first (same technique already used for Purchase's
    // equivalent save endpoint — measured 56-60s through the Supabase client
    // in this environment vs a few seconds direct; RETURNING * preserves the
    // exact same "full updated row" shape the Supabase .select().single() call
    // below produced, since `updated` is both returned to the client and used
    // in the audit log's `after` field). Falls back to the Supabase client
    // when DATABASE_URL/local pg isn't available — no behavior change.
    let updated: any;
    if (postedEdit) {
      // One transaction: lock the bill, post the difference to the ledger, save the bill. Either both happen or neither.
      const newTotal = body.orderTotal === undefined ? Number(before.order_total) : Number(body.orderTotal);
      const done = await withLocalPg((sql) => sql.begin(async (tx: any) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;
        const [locked] = await tx`select * from public.sales_orders where id = ${params.id}::uuid and deleted_at is null for update`;
        if (!locked || String(locked.updated_at) !== String(before.updated_at) || !isPostedEditCandidate(locked)) {
          throw new ApiClientError(t(session.preferredLanguage, "so.posted_edit_changed" as any, "This bill changed after it was opened. Reload it before saving."), { status: 409, code: "SALES_BOOKING_CHANGED" });
        }
        const adjustment = await postSalesBookingAdjustment(tx, locked, newTotal, `edited by ${session.fullName || session.email || session.userId}`);
        const trail = Array.isArray(locked.form_data?.postedEdits) ? locked.form_data.postedEdits : [];
        (patch.form_data as any).postedEdits = [...trail, {
          at: new Date().toISOString(), by: session.userId, fromTotal: Number(locked.order_total), toTotal: newTotal,
          adjustmentId: adjustment?.adjustmentId ?? null, delta: adjustment?.delta ?? 0,
        }];
        const rows = await tx`UPDATE public.sales_orders SET ${tx(patch as any)} WHERE id = ${params.id}::uuid RETURNING *`;
        return { row: rows[0], adjustment };
      }));
      if (!done?.row) throw new Error("The posted bill was not saved.");
      updated = done.row;
    }
    const viaPgUpdate = postedEdit ? updated : await withLocalPg(async (sql) => {
      const rows = repairsMissingLocalScope
        ? await sql`UPDATE public.sales_orders SET ${sql(patch as any)} WHERE id = ${params.id}
            AND (
              (country_id IS NULL AND country_branch_id IS NULL AND city_branch_id IS NULL)
              OR (${fillsMissingCityBranchOnly}::boolean AND city_branch_id IS NULL
                AND country_id IS NOT DISTINCT FROM ${before.country_id ?? null}::uuid
                AND country_branch_id IS NOT DISTINCT FROM ${before.country_branch_id ?? null}::uuid)
            )
            AND lower(sales_status) = 'draft' AND coalesce(paid_amount, 0) = 0
            AND coalesce(ledger_posting_status, '') NOT IN ('posted', 'transferred')
            AND coalesce(form_data->'workflow'->>'transferClaimAt', '') = ''
            AND date_trunc('milliseconds', updated_at) IS NOT DISTINCT FROM date_trunc('milliseconds', ${before.updated_at}::timestamptz) -- JS Dates carry milliseconds; rows may hold microseconds
            RETURNING *`
        : await sql`UPDATE public.sales_orders SET ${sql(patch as any)} WHERE id = ${params.id} RETURNING *`;
      if (repairsMissingLocalScope && rows.length !== 1) {
        throw new ApiClientError("The Sales Booking changed. Refresh and try again.", { status: 409, code: "SALES_BOOKING_CHANGED" });
      }
      return rows[0] ?? null;
    });
    if (repairsMissingLocalScope && !viaPgUpdate) {
      throw new ApiClientError("The Sales Booking changed. Refresh and try again.", { status: 409, code: "SALES_BOOKING_CHANGED" });
    }
    if (viaPgUpdate) {
      updated = viaPgUpdate;
    } else if (postedEdit) {
      throw new Error("The posted bill was not saved.");
    } else {
      const { data, error } = await supabase
        .from("sales_orders")
        .update(patch)
        .eq("id", params.id)
        .select()
        .single();
      if (error) throw error;
      updated = data;
    }

    // Every content edit of a saved booking (Sales Booking or Local Sales) goes to the Edit History ("journal edit") with
    // before / after, so the register can show how many times this bill was edited.
    const IGNORED = new Set(["updated_at", "updated_by", "last_modified_at", "translation_status", "search_vector"]);
    const editedFields = changedFields(before, updated).filter((k) => !IGNORED.has(k));
    if (changesSalesBookingContent(body as Record<string, unknown>) && editedFields.length > 0) {
      await writeRecordChangeHistory({
        recordTable: "sales_orders", recordId: params.id, action: "update", actorId: session.userId,
        countryId: (updated as any)?.country_id ?? (before as any).country_id ?? null,
        cityBranchId: (updated as any)?.city_branch_id ?? (before as any).city_branch_id ?? null,
        beforeData: before, afterData: updated,
      });
    }

    if (body.formData !== undefined || body.customerName !== undefined || body.productSummary !== undefined) {
      try {
      // A posted-bill edit already saved the merged data (with its edit history); writing the browser's copy back
      // would erase that history, so translate and store the saved copy instead.
      const effectiveFormData = postedEdit && (updated as any)?.form_data
        ? (updated as any).form_data
        : body.formData ?? (before as any).form_data ?? {};
      const originalLanguage = body.originalLanguage ?? (effectiveFormData as any).translationOriginalLanguage ?? "en";
      const fields = salesOrderTranslationFields({
        formData: effectiveFormData,
        customerName: body.customerName ?? (before as any).customer_name,
        productSummary: body.productSummary ?? (before as any).product_summary
      }).map((field) => ({ ...field, translations: body.translations?.[field.fieldName] }));
      const translationResults = await saveVerifiedEnterpriseRecordTranslations({
        recordTable: "sales_orders", recordId: params.id, originalLanguage, actorId: session.userId, fields, source: "auto"
      });
      const translationStatus = {
        status: translationResults.every((result) => result.status === "complete") ? "complete" : "pending",
        fields: Object.fromEntries(translationResults.map((result) => [result.fieldName, { status: result.status, missingLanguages: result.missingLanguages }]))
      };
      const admin = createSupabaseAdminClient() as any;
      await admin.from("sales_orders").update({ form_data: {
        ...(effectiveFormData as any),
        translations: Object.fromEntries(translationResults.map((result) => [result.fieldName, result.translations])),
        translationStatus,
        translationOriginalLanguage: originalLanguage
      } }).eq("id", params.id);
      } catch (translationError) {
        console.warn("Sales-order translations remain pending after update persistence failure:", translationError);
      }
    }

    await writeAuditLog({
      action: "update",
      entityTable: "sales_orders",
      entityId: params.id,
      before,
      after: updated,
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ order: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const params = paramsSchema.parse(await context.params);

    const supabase = await createApiSupabaseClient();
    const before = await requireSupabaseData(
      supabase
        .from("sales_orders")
        .select("*")
        .eq("id", params.id)
        .is("deleted_at", null)
        .maybeSingle()
    );

    if (!before) {
      return NextResponse.json({ ok: false, error: { message: t(session.preferredLanguage, "so.not_found", "Sales order not found") } }, { status: 404 });
    }

    authorizeApiScope(session, {
      resource: "sales",
      action: "delete",
      countryId: (before as any).country_id,
      countryBranchId: (before as any).country_branch_id,
      cityBranchId: (before as any).city_branch_id
    });

    // A bill with a ledger posting, payments, loading or a transfer cannot be silently deleted: its journal lines and
    // payments would stay live and the customer balance would stay wrong. It needs a controlled cancellation.
    const impact = getDbUrl() ? await withReadPg((sql: any) => loadSalesDeleteImpact(sql, params.id)) : null;
    const blockers = impact ? salesDeleteBlockers(impact) : [];
    if (isSalesBookingEditLocked(before as any) && !blockers.includes("posted_to_ledger") && !blockers.includes("transferred")) blockers.push("locked_state");
    if (blockers.length) {
      throw new ApiClientError(
        t(session.preferredLanguage, "so.delete_blocked_linked", "This Sales Booking has linked ledger, payment, loading or transfer records and cannot be deleted. Cancel it with a reversal instead."),
        { status: 409, code: "SALES_CANCELLATION_REQUIRED", details: { blockers, impact } }
      );
    }

    const { data: deleted, error } = await supabase
      .from("sales_orders")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", params.id)
      .select()
      .single();

    if (error) {
      throw error;
    }

    // A deleted draft gives its reserved goods back to the lot.
    await releaseForOrder({ salesOrderId: params.id, formData: (before as any).form_data, userId: session.userId, reason: "Sales order deleted" });

    await writeAuditLog({
      action: "delete",
      entityTable: "sales_orders",
      entityId: params.id,
      before,
      after: deleted,
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
