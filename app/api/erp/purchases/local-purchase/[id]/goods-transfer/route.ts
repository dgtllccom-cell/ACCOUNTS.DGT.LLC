export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/api/supabase";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { createInterCountryTrade, createTransfer, ensureLotsForPurchase, getJournal, localizeLotNames, warehouseTransferContexts } from "@/lib/services/goods-transfer-service";
import { assertWarehouseTransferAccess, canApproveWarehouseCorrection, canOperateWarehouseTransfers, canSeeWarehouseTransferContext } from "@/lib/services/warehouse-transfer-access";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordFields } from "@/lib/i18n/localize-records";
import { hasRolePermission } from "@/lib/permissions/middleware";

const uuid = z.string().uuid();

const transferSchema = z.object({
  lotId: uuid,
  purpose: z.enum(["own_warehouse", "dgt_warehouse", "third_party_warehouse", "hold"]),
  warehouseIntent: z.enum(["dispatch", "correction"]).optional(),
  previousTransferId: uuid.optional(),
  qty: z.coerce.number().positive(),
  idempotencyKey: z.string().trim().min(8).max(120),
  source: z.object({
    warehouseId: uuid.nullable().optional(),
    label: z.string().optional(),
    rack: z.string().optional(),
    stockRowId: uuid.optional(),
    expectedQty: z.number().finite().positive().optional(),
  }),
  dest: z
    .object({
      warehouseId: uuid.nullable().optional(),
      rack: z.string().optional(),
      countryId: uuid.nullable().optional(),
      countryBranchId: uuid.nullable().optional(),
      cityBranchId: uuid.nullable().optional(),
    })
    .optional(),
  provider: z
    .object({
      accountId: uuid.nullable().optional(),
      name: z.string().optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      countryId: uuid.nullable().optional(),
      stateProvinceId: uuid.nullable().optional(),
      cityId: uuid.nullable().optional(),
      contractRef: z.string().optional(),
      storageCharge: z.coerce.number().nullable().optional(),
      chargeCurrency: z.string().nullable().optional(),
    })
    .optional(),
  transport: z.record(z.string(), z.unknown()).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const initializeSchema = z.object({ action: z.literal("initialize_lots") }).strict();

const tradeSchema = z.object({
  purpose: z.literal("export_dgt_branch"),
  lotId: uuid,
  qty: z.coerce.number().positive(),
  idempotencyKey: z.string().trim().min(8).max(120),
  source: z.object({ warehouseId: uuid.nullable().optional(), label: z.string().optional(), rack: z.string().optional() }),
  destCountryBranchId: uuid,
  destCityBranchId: uuid.nullable().optional(),
  destBranchCode: z.string().trim().min(1, "The destination branch code is required."),
  destWarehouseId: uuid,
  approvedExchangeRate: z.coerce.number().positive("An approved exchange rate is required."),
  saleUnitRate: z.coerce.number().positive("The inter-country sale rate is required."),
  ledgers: z.object({ receivable: uuid, sales: uuid, cogs: uuid, destInventory: uuid, destPayable: uuid }),
  transport: z.record(z.string(), z.unknown()).optional(),
  notes: z.string().nullable().optional(),
});

async function loadPurchaseScope(sql: any, id: string) {
  const [p] = await sql`select id, status, country_id, country_branch_id, city_branch_id from public.local_purchases where id = ${id}::uuid and deleted_at is null`;
  if (!p) {
    throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
  }
  return p;
}

/** Read-only journal. Browsing a posted purchase must not initialize or move live stock. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    uuid.parse(id);

    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const out = await withLocalPg(async (sql) => {
      const p = await loadPurchaseScope(sql, id);
      authorizeApiScope(session, {
        resource: "purchases", action: "read",
        countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
      });
      const [journal, allWarehouses, branches, paidRows, countries] = await Promise.all([
        getJournal(sql, id),
        warehouseTransferContexts(sql),
        sql`
          select cb.id, cb.name, cb.country_id from public.country_branches cb
          where cb.deleted_at is null and cb.country_id = ${p.country_id}::uuid order by cb.name`,
        // Money actually paid: ledger-verified posted payments only (same rule as the loading gate), never the booked advance.
        sql`
          select coalesce(sum(amount), 0)::float8 as paid from public.purchase_order_payments
          where local_purchase_id = ${id}::uuid and deleted_at is null and status = 'posted' and kind <> 'booking'
            and posted_to_journal = true and roznamcha_entry_id is not null and debit_ledger_id is not null and credit_ledger_id is not null`,
        // Every query in this batch must keep a parameter: one without any, pipelined with the others, hangs the pooled connection.
        sql`select id, name from public.countries where deleted_at is null and id is distinct from ${p.country_id}::uuid order by name`,
      ]);
      // Read-only (this PR): lots are created with the posting or by the explicit initialize_lots action, never by browsing.
      const warehouses = allWarehouses.filter((w) => canSeeWarehouseTransferContext(session, w)
        && (w.country_id === p.country_id || session.isSuperAdmin));
      // Names are shown in the viewer's language (original value kept if no translation exists).
      const pu = journal.purchase;
      const accounts = [{ id: pu.drAccountId, name: pu.purchaseAccountName }, { id: pu.crAccountId, name: pu.salesAccountName }];
      const [locWarehouses, locBranches, locCountries, locAccounts] = await Promise.all([
        localizeRecordFields(warehouses as any[], "warehouses", ["warehouse_name"], lang).catch(() => warehouses),
        localizeRecordFields(branches as any[], "country_branches", ["name"], lang).catch(() => branches),
        localizeRecordFields(countries as any[], "countries", ["name"], lang).catch(() => countries),
        localizeRecordFields(accounts.filter((a) => a.id) as any[], "enterprise_accounts", ["name"], lang).catch(() => accounts),
      ]);
      const lots = await localizeLotNames(journal.lots as any[], lang);
      const accountName = (id: unknown, name: string | null) => (locAccounts as any[]).find((a) => a.id === id)?.name ?? name;
      const purchase = { ...pu, purchaseAccountName: accountName(pu.drAccountId, pu.purchaseAccountName), salesAccountName: accountName(pu.crAccountId, pu.salesAccountName) };
      const canOperate = p.status === "posted" && canOperateWarehouseTransfers(session);
      return {
        ...journal, purchase, lots, notPosted: p.status !== "posted", lotsError: null,
        canInitializeWarehouseLots: canOperate, canReceiveWarehouseTransfers: canOperate,
        canApproveWarehouseCorrections: canOperate && canApproveWarehouseCorrection(session, p),
        warehouses: locWarehouses, branches: locBranches, countries: locCountries,
        verifiedPaid: Number((paidRows as any[])[0]?.paid ?? 0), canReverse: hasRolePermission(session, "purchases", "post"),
      };
    });
    return apiOk(out);
  } catch (error) {
    return handleApiError(error);
  }
}

/** Records a physical-destination decision. Only the separate, existing inter-country trade may post finances. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    uuid.parse(id);

    const raw = await request.json();
    const body = raw?.action === "initialize_lots"
      ? initializeSchema.parse(raw)
      : raw?.purpose === "export_dgt_branch" ? tradeSchema.parse(raw) : transferSchema.parse(raw);

    const result = await withLocalPg(async (sql) => {
      const p = await loadPurchaseScope(sql, id);
      authorizeApiScope(session, {
        resource: "purchases", action: "update",
        countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
      });
      // Moving goods that were already transferred (dispatch or correction) needs approval permission and a reason.
      if ("warehouseIntent" in body && body.warehouseIntent) {
        authorizeApiScope(session, {
          resource: "approvals", action: "approve",
          countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
        });
        if (!body.notes || body.notes.length < 3) {
          throw new ApiClientError("Enter the reason for transferring these goods again.", { status: 400, code: "REASON_REQUIRED" });
        }
      }
      return sql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: session.userId, role: "authenticated" })}, true)`;
        if ("action" in body) {
          const initialized = await ensureLotsForPurchase(tx, id, session.userId,
            (warehouse) => assertWarehouseTransferAccess(session, warehouse));
          return { initialized };
        }
        await ensureLotsForPurchase(tx, id, session.userId,
          (warehouse) => assertWarehouseTransferAccess(session, warehouse));
        const [lot] = await tx`select local_purchase_id from public.purchase_lots where id = ${body.lotId}::uuid`;
        if (!lot || lot.local_purchase_id !== id) throw new ApiClientError("That lot does not belong to this purchase.", { status: 400, code: "LOT_MISMATCH" });
        if (body.purpose === "export_dgt_branch") return createInterCountryTrade(tx, { ...body, userId: session.userId });
        return createTransfer(tx, {
          ...body, userId: session.userId,
          authorizeWarehouse: (warehouse, side) => assertWarehouseTransferAccess(session, warehouse, {
            approval: body.warehouseIntent === "correction",
            routingOnly: side === "destination" && body.purpose === "dgt_warehouse",
          }),
        });
      });
    });
    const tr = (result as any)?.transfer;
    if (tr && !(result as any)?.replayed) {
      await writeAuditLog({ action: "goods_transfer_create", entityTable: "goods_transfers", entityId: tr.id, before: null, after: { ...tr, trade: (result as any)?.trade?.trade_ref ?? null }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    }
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
