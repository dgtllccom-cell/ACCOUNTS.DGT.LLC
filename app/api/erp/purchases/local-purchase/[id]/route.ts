export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";
import { assertBusinessCityBranch } from "@/lib/api/branch-scope-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/api/supabase";
import { withLocalPg } from "@/lib/db/local-postgres";
import { localPurchaseUpdateSchema } from "@/lib/purchases/local-purchase-update-schema";

/**
 * Full-field update for a DRAFT local purchase, by its real id. The base
 * /api/erp/purchases/local-purchase route only exposes POST (create) and a
 * narrow PATCH for goods-receipt confirmation — there was no way to persist
 * an edited draft's own fields, so "Edit Draft" in local-purchase-view.tsx
 * always POSTed a brand-new record and left the original draft orphaned.
 * This mirrors the POST route's column list so create and edit stay in sync.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    const payload = localPurchaseUpdateSchema.parse(await request.json());

    const isSuperAdmin = Boolean(
      session.isSuperAdmin ||
      (session as any).scopes?.isSuperAdmin ||
      session.roles?.includes("super_admin") ||
      (session as any).role === "super_admin"
    );

    const isCountryAdmin = Boolean(
      session.roles?.some((r: string) => isCountryLevelRole(r)) ||
      isCountryLevelRole(String((session as any).role || "")) ||
      ((session.countryIds?.length ?? 0) > 0 &&
        (session.cityBranchIds?.length ?? 0) === 0 &&
        (session.countryBranchIds?.length ?? 0) === 0)
    );
    const canEditPosted = isSuperAdmin || isCountryAdmin;

    const existing = await withLocalPg(async (sql) => {
      const rows = await sql`
        select id, country_id, country_branch_id, city_branch_id, status,
               roznamcha_entry_id, journal_entry_id, journal_serial_no,
               purchase_account_no, sales_account_no, broker_account_no
        from public.local_purchases
        where id = ${id}::uuid and deleted_at is null
        limit 1
      `;
      return rows[0] ?? null;
    });
    if (!existing) throw new ApiClientError("Local purchase record not found", { status: 404, code: "NOT_FOUND" });

    // A posted bill has ledger balances and stock behind it: only /correction may change it.
    if ((existing as any).roznamcha_entry_id) {
      throw new ApiClientError("This bill is posted. Open it from Local Purchase and use Edit Bill, then Transfer & Post.", { status: 409, code: "LP_POSTED_USE_CORRECTION" });
    }

    const isDraft = String((existing as any).status || "").toLowerCase() === "draft";
    if ((!isDraft || payload.fromTransferRegister) && !canEditPosted) {
      throw new ApiClientError(
        "Edit Bill is available only to Super Admin and authorized Country Admin within their permitted scope.",
        { status: 403, code: "FORBIDDEN" }
      );
    }

    const countryBranchId = payload.countryBranchId ?? (existing as any).country_branch_id;
    const cityBranchId = payload.cityBranchId !== undefined ? payload.cityBranchId : (existing as any).city_branch_id;

    authorizeApiScope(session, {
      resource: "purchases",
      action: "update",
      countryId: (existing as any).country_id,
      countryBranchId,
      cityBranchId: cityBranchId ?? null,
    });
    await assertBusinessCityBranch(cityBranchId ?? null);

    // The legacy cascade updates voucher amounts/labels, but never reclassifies
    // ledger accounts. Do not report a successful edit that leaves two different
    // sets of accounts on the bill and its original posting.
    const accountRef = (value: unknown) => String(value ?? "").trim();
    const changesAccount =
      accountRef(payload.purchaseAccountNo) !== accountRef(existing.purchase_account_no) ||
      accountRef(payload.salesAccountNo) !== accountRef(existing.sales_account_no) ||
      accountRef(payload.brokerAccountNo) !== accountRef(existing.broker_account_no);
    const lockedAccounts =
      String(existing.status || "").toLowerCase() === "posted" ||
      Boolean(existing.roznamcha_entry_id || existing.journal_entry_id);
    const accountCorrectionRequired = () => new ApiClientError(
      "Accounts on a posted or linked purchase require an accounting correction; they cannot be changed here.",
      { status: 409, code: "LOCAL_PURCHASE_ACCOUNT_CORRECTION_REQUIRED" }
    );
    if (changesAccount && lockedAccounts) throw accountCorrectionRequired();

    const updatedViaPg = await withLocalPg(async (sql) => {
      const statusFilter = canEditPosted ? sql`` : sql`and status = 'draft'`;
      // Recheck on the write, not only on the preceding read: a simultaneous
      // posting must not let a previously unlinked account change slip through.
      const accountFilter = changesAccount
        ? sql`and status = ${existing.status} and roznamcha_entry_id is null and journal_entry_id is null`
        : sql``;
      const rows = await sql`
        update public.local_purchases set
          country_branch_id = ${countryBranchId}, city_branch_id = ${cityBranchId || null},
          goods_id = ${payload.goodsId || null}, purchase_account_no = ${payload.purchaseAccountNo || null},
          sales_account_no = ${payload.salesAccountNo || null}, broker_account_no = ${payload.brokerAccountNo || null},
          contract_no = ${payload.contractNo || null},
          brand = ${payload.brand || null}, size = ${payload.size || null},
          chassis_code = ${payload.chassisCode || null}, lot_no = ${payload.lotNo || null},
          goods_name = ${payload.goodsName}, supplier_name = ${payload.supplierName || null},
          payment_mode = ${payload.paymentMode || "Cash"}, shipping_mode = ${payload.shippingMode || "Local Market"},
          origin_country_id = ${payload.originCountryId || null}, origin_country_name = ${payload.originCountryName || "Local"},
          advance_percentage = ${payload.advancePercentage || 0}, advance_amount = ${payload.advanceAmount || 0},
          remaining_balance = ${payload.remainingBalance || 0}, warehouse_name = ${payload.warehouseName || null},
          warehouse_id = ${payload.warehouseId || null}, supplier_person_id = ${payload.supplierPersonId || null},
          warehouse_plot_no = ${payload.warehousePlotNo || null}, transfer_date = ${payload.transferDate || null},
          truck_no = ${payload.truckNo || null}, driver_name = ${payload.driverName || null},
          quantity_name = ${payload.quantityName}, quantity_kgs = ${payload.quantityKgs},
          total_gross_weight = ${payload.totalGrossWeight}, empty_kgs = ${payload.emptyKgs},
          net_weight = ${payload.netWeight}, divide_kgs = ${payload.divideKgs}, numbers = ${payload.numbers},
          rate_type = ${payload.rateType}, purchase_rate = ${payload.purchaseRate},
          purchase_currency = ${payload.purchaseCurrency}, exchange_rate = ${payload.exchangeRate},
          local_currency = ${payload.localCurrency}, purchase_cost = ${payload.purchaseCost},
          apply_tax = ${payload.applyTax || "No"}, tax_type = ${payload.taxType || "VAT"},
          tax_percentage = ${payload.taxPercentage || 0}, tax_amount = ${payload.taxAmount || 0},
          final_cost = ${payload.finalCost},
          line_items = ${sql.json(payload.lineItems as any)}, extra_charges = ${sql.json(payload.extraCharges as any)},
          loading_details = ${sql.json(payload.loadingDetails as any)},
          loading_date = ${payload.loadingDate || null}, remarks = ${payload.remarks || null},
          updated_at = now()
        where id = ${id}::uuid and deleted_at is null ${statusFilter} ${accountFilter}
        returning *
      `;
      return rows[0] ?? null;
    });

    let updated = updatedViaPg;
    if (!updated) {
      const supabase = createSupabaseAdminClient();
      let query = (supabase as any).from("local_purchases").update({
        country_branch_id: countryBranchId, city_branch_id: cityBranchId || null,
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
        updated_at: new Date().toISOString(),
      }).eq("id", id).is("deleted_at", null);

      if (!canEditPosted) {
        query = query.eq("status", "draft");
      }

      if (changesAccount) {
        query = query.eq("status", existing.status).is("roznamcha_entry_id", null).is("journal_entry_id", null);
      }
      const selection = query.select();
      const { data, error } = await (changesAccount ? selection.maybeSingle() : selection.single());
      if (error) throw error;
      if (!data && changesAccount) throw accountCorrectionRequired();
      updated = data;
    }

    if (!updated) throw new ApiClientError("Local purchase record not found or update not permitted", { status: 404, code: "NOT_FOUND" });

    try {
      await writeAuditLog({
        action: "local_purchase.update",
        entityTable: "local_purchases",
        entityId: id,
        companyId: (existing as any).company_id ?? null,
        before: existing,
        after: updated,
      });
    } catch (auditErr) {
      console.warn("[LocalPurchase PATCH] Audit log notice:", auditErr);
    }

    try {
      const { syncRecordTranslations } = await import("@/lib/i18n/record-translation-sync");
      await syncRecordTranslations({ table: "local_purchases", recordId: updated.id, record: updated });
    } catch (i18nErr) {
      console.warn("Multilingual sync notice:", i18nErr);
    }

    return NextResponse.json({ ok: true, data: { purchase: updated, cascaded: false } });
  } catch (err: any) {
    return handleApiError(err);
  }
}
