export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeGoods } from "@/lib/i18n/transliteration";
import {
  confirmWarehouseInboundReceipt,
  createWarehouseInboundTransfer,
  ensureWarehouseInboundTable,
  listPendingInboundForWarehouse,
} from "@/lib/services/warehouse-inbound-server";
import { warehouseAccountNumber, warehouseRegisterScope } from "@/lib/stock/warehouse-register-scope";

const getSchema = z.object({
  warehouseId: z.string().uuid(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("dispatch"),
    sourceType: z.enum(["purchase_loading", "local_purchase", "purchase_journal"]),
    sourceId: z.string().uuid(),
    purchaseOrderId: z.string().uuid().nullable().optional(),
    localPurchaseId: z.string().uuid().nullable().optional(),
    warehouseId: z.string().uuid(),
    countryId: z.string().uuid().nullable().optional(),
    countryBranchId: z.string().uuid().nullable().optional(),
    cityBranchId: z.string().uuid().nullable().optional(),
    warehouseAccountNo: z.string().trim().max(120).optional().default(""),
    dispatchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expectedReceivingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    purchaseBillNo: z.string().trim().max(160).optional().default(""),
    blNo: z.string().trim().max(160).optional().default(""),
    containerNo: z.string().trim().max(160).optional().default(""),
    goodsId: z.string().uuid().nullable().optional(),
    goodsName: z.string().trim().max(240).optional().default(""),
    quantity: z.coerce.number().positive(),
    unit: z.string().trim().max(60).optional().default("UNIT"),
    grossWeightKg: z.coerce.number().min(0).nullable().optional(),
    netWeightKg: z.coerce.number().min(0).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  }),
  z.object({
    action: z.literal("confirm_receipt"),
    transferId: z.string().uuid(),
    actualReceivingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    receivedQuantity: z.coerce.number().positive().nullable().optional(),
    receiptNotes: z.string().trim().max(500).nullable().optional(),
  }),
]);

async function loadScopedWarehouse(sql: any, session: any, warehouseId: string) {
  const scopeCondition = warehouseRegisterScope(sql, session);
  const accountNumber = warehouseAccountNumber(sql);
  const [row] = await sql`
    SELECT
      w.id::text AS warehouse_id,
      w.warehouse_name,
      coalesce(${accountNumber}, '') AS account_no,
      coalesce(account.country_id, w.country_id)::text AS country_id,
      account.country_branch_id::text AS country_branch_id,
      account.city_branch_id::text AS city_branch_id
    FROM public.warehouses w
    LEFT JOIN LATERAL (
      SELECT ea.id, ea.account_number, ea.code, ea.country_id, ea.country_branch_id, ea.city_branch_id
      FROM (
        SELECT (to_jsonb(w)->>'account_id')::uuid AS account_id, 0 AS priority
        UNION ALL
        SELECT link.account_id, CASE WHEN link.is_primary THEN 1 ELSE 2 END
        FROM public.enterprise_account_warehouses link
        WHERE link.warehouse_id = w.id
      ) candidate
      JOIN public.enterprise_accounts ea ON ea.id = candidate.account_id AND ea.deleted_at IS NULL
      ORDER BY candidate.priority, ea.id
      LIMIT 1
    ) account ON true
    LEFT JOIN public.countries c ON c.id = coalesce(account.country_id, w.country_id)
    LEFT JOIN public.country_branches cb ON cb.id = account.country_branch_id
    LEFT JOIN public.city_branches cib ON cib.id = account.city_branch_id
    WHERE w.id = ${warehouseId}::uuid
      AND w.deleted_at IS NULL
      ${scopeCondition}
    LIMIT 1
  `;
  return row ?? null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "inventory", action: "read" });
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));
    const q = getSchema.parse(Object.fromEntries(sp.entries()));

    const rows = await withLocalPg(async (sql) => {
      const warehouse = await loadScopedWarehouse(sql, session, q.warehouseId);
      if (!warehouse) return null;
      return await listPendingInboundForWarehouse(sql, q.warehouseId);
    });

    if (!rows) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);
    const localized = rows.map((r) => ({
      ...r,
      goods_name: r.goods_name ? localizeGoods(r.goods_name, lang) : r.goods_name,
    }));
    return apiOk({ pendingInbound: localized, lang });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = postSchema.parse(await request.json());

    if (body.action === "dispatch") {
      if (body.expectedReceivingDate < body.dispatchDate) {
        return apiError("INVALID_DATES", "Expected receiving date cannot be before dispatch date.", 400);
      }

      const result = await withLocalPg(async (sql) => {
        const warehouse = await loadScopedWarehouse(sql, session, body.warehouseId);
        if (!warehouse) return null;

        authorizeApiScope(session, {
          resource: "purchases",
          action: "update",
          countryId: warehouse.country_id ?? body.countryId ?? null,
          countryBranchId: warehouse.country_branch_id ?? body.countryBranchId ?? null,
          cityBranchId: warehouse.city_branch_id ?? body.cityBranchId ?? null,
        });

        return await createWarehouseInboundTransfer(sql, {
          sourceType: body.sourceType,
          sourceId: body.sourceId,
          purchaseOrderId: body.purchaseOrderId ?? null,
          localPurchaseId: body.localPurchaseId ?? null,
          warehouseId: body.warehouseId,
          countryId: warehouse.country_id ?? body.countryId ?? null,
          countryBranchId: warehouse.country_branch_id ?? body.countryBranchId ?? null,
          cityBranchId: warehouse.city_branch_id ?? body.cityBranchId ?? null,
          warehouseAccountNo: body.warehouseAccountNo || warehouse.account_no || "",
          dispatchDate: body.dispatchDate,
          expectedReceivingDate: body.expectedReceivingDate,
          purchaseBillNo: body.purchaseBillNo,
          blNo: body.blNo,
          containerNo: body.containerNo,
          goodsId: body.goodsId ?? null,
          goodsName: body.goodsName,
          quantity: body.quantity,
          unit: body.unit,
          grossWeightKg: body.grossWeightKg ?? null,
          netWeightKg: body.netWeightKg ?? null,
          notes: body.notes ?? null,
          userId: session.userId,
        });
      });

      if (!result) return apiError("NOT_FOUND", "Target warehouse not found or access denied.", 404);
      return apiOk(result);
    }

    // action === "confirm_receipt"
    const receiptResult = await withLocalPg(async (sql) => {
      await ensureWarehouseInboundTable(sql);
      const [transfer] = await sql`
        SELECT id::text AS id, warehouse_id::text AS warehouse_id, country_id::text AS country_id,
               country_branch_id::text AS country_branch_id, city_branch_id::text AS city_branch_id
        FROM public.warehouse_inbound_transfers
        WHERE id = ${body.transferId}::uuid
        LIMIT 1
      `;
      if (!transfer) return null;

      authorizeApiScope(session, {
        resource: "warehouses",
        action: "update",
        countryId: transfer.country_id ?? null,
        countryBranchId: transfer.country_branch_id ?? null,
        cityBranchId: transfer.city_branch_id ?? null,
      });

      return await confirmWarehouseInboundReceipt(sql, {
        transferId: body.transferId,
        actualReceivingDate: body.actualReceivingDate,
        receivedQuantity: body.receivedQuantity ?? null,
        receiptNotes: body.receiptNotes ?? null,
        userId: session.userId,
      });
    });

    if (!receiptResult) return apiError("NOT_FOUND", "Pending inbound transfer not found.", 404);
    return apiOk(receiptResult);
  } catch (error) {
    return handleApiError(error);
  }
}
