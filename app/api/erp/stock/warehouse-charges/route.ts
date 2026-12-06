export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import {
  computeWarehouseSummaryBundle,
  createOrReuseMonthlyInvoice,
  ensureWarehouseChargeTables,
} from "@/lib/services/warehouse-charges-server";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";

const getSchema = z.object({
  warehouseId: z.string().uuid(),
  lotKey: z.string().trim().max(180).optional(),
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save_rates"),
    warehouseId: z.string().uuid(),
    currency: z.string().trim().min(1).max(10).default("AED"),
    storageRatePerUnitMonth: z.coerce.number().min(0).max(1e9),
    goodsInRate: z.coerce.number().min(0).max(1e9),
    goodsOutRate: z.coerce.number().min(0).max(1e9),
    freeDays: z.coerce.number().int().min(0).max(3650).default(0),
    capacity: z.string().trim().max(80).optional().default(""),
  }),
  z.object({
    action: z.literal("generate_invoice"),
    warehouseId: z.string().uuid(),
    billingMonth: z.string().regex(/^\d{4}-\d{2}$/),
    lotKey: z.string().trim().max(180).optional().default(""),
    lotNo: z.string().trim().max(180).optional().default(""),
    goodsName: z.string().trim().max(240).optional().default(""),
    billToName: z.string().trim().max(240).optional().default(""),
    billToAccount: z.string().trim().max(120).optional().default(""),
  }),
]);

async function loadScopedWarehouseHeader(sql: any, session: any, warehouseId: string) {
  const source = warehouseRegisterSource(sql);
  const scopeCondition = warehouseRegisterScope(sql, session);
  const accountNumber = warehouseAccountNumber(sql);
  const [warehouse] = await sql`
    SELECT
      w.id::text AS warehouse_id,
      w.warehouse_name,
      coalesce(w.full_address, '') AS full_address,
      coalesce(w.owner_name, '') AS owner_name,
      coalesce(w.contact_number, '') AS contact_number,
      coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
      coalesce(w.status, 'Active') AS status,
      coalesce(${accountNumber}, '') AS account_no,
      account.id::text AS account_id,
      coalesce(account.name, w.warehouse_name) AS account_name,
      account.country_id::text AS country_id,
      account.country_branch_id::text AS country_branch_id,
      account.city_branch_id::text AS city_branch_id,
      coalesce(c.name, '') AS country_name,
      coalesce(cb.name, '') AS main_branch_name,
      coalesce(cib.name, cib.city_name, '') AS city_branch_name,
      coalesce(c.currency_code, 'AED') AS country_currency,
      coalesce(comp.company_name, 'DAMAAN GENERAL TRADING L.L.C') AS company_name,
      coalesce(comp.logo_url, '') AS company_logo
    FROM (SELECT w2.* FROM public.warehouses w2 WHERE w2.id = ${warehouseId}::uuid AND w2.deleted_at IS NULL) w
    LEFT JOIN LATERAL (
      SELECT ea.id, ea.name, ea.account_number, ea.code, ea.country_id, ea.country_branch_id, ea.city_branch_id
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
    LEFT JOIN public.country_company_profiles comp ON comp.country_id = c.id
    WHERE true ${scopeCondition}
    LIMIT 1
  `;
  void source;
  return warehouse ?? null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));
    const q = getSchema.parse(Object.fromEntries(sp.entries()));

    const data = await withLocalPg(async (sql) => {
      const warehouse = await loadScopedWarehouseHeader(sql, session, q.warehouseId);
      if (!warehouse) return null;

      authorizeApiScope(session, {
        resource: "warehouses",
        action: "read",
        countryId: warehouse.country_id ?? null,
        countryBranchId: warehouse.country_branch_id ?? null,
        cityBranchId: warehouse.city_branch_id ?? null,
      });

      const bundle = await computeWarehouseSummaryBundle(sql, q.warehouseId, warehouse.account_id ?? null, {
        lotKey: q.lotKey,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        fallbackCurrency: warehouse.country_currency || "AED",
      });

      return { warehouse, ...bundle, lang };
    });

    if (!data) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const body = postSchema.parse(await request.json());

    const result = await withLocalPg(async (sql) => {
      const warehouse = await loadScopedWarehouseHeader(sql, session, body.warehouseId);
      if (!warehouse) return null;

      authorizeApiScope(session, {
        resource: "warehouses",
        action: "update",
        countryId: warehouse.country_id ?? null,
        countryBranchId: warehouse.country_branch_id ?? null,
        cityBranchId: warehouse.city_branch_id ?? null,
      });

      await ensureWarehouseChargeTables(sql);

      if (body.action === "save_rates") {
        await sql`
          INSERT INTO public.warehouse_rate_masters (
            warehouse_id, currency, storage_rate_per_unit_month, goods_in_rate, goods_out_rate, free_days, capacity, updated_by, updated_at
          ) VALUES (
            ${body.warehouseId}::uuid, ${body.currency}, ${body.storageRatePerUnitMonth},
            ${body.goodsInRate}, ${body.goodsOutRate}, ${body.freeDays}, ${body.capacity || null},
            ${session.userId}::uuid, now()
          )
          ON CONFLICT (warehouse_id) DO UPDATE SET
            currency = EXCLUDED.currency,
            storage_rate_per_unit_month = EXCLUDED.storage_rate_per_unit_month,
            goods_in_rate = EXCLUDED.goods_in_rate,
            goods_out_rate = EXCLUDED.goods_out_rate,
            free_days = EXCLUDED.free_days,
            capacity = EXCLUDED.capacity,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
        `;
        return { saved: true };
      }

      // action === "generate_invoice"
      const monthStart = `${body.billingMonth}-01`;
      const [y, m] = body.billingMonth.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const monthEnd = `${body.billingMonth}-${String(lastDay).padStart(2, "0")}`;

      const bundle = await computeWarehouseSummaryBundle(sql, body.warehouseId, warehouse.account_id ?? null, {
        lotKey: body.lotKey || undefined,
        dateFrom: monthStart,
        dateTo: monthEnd,
        fallbackCurrency: warehouse.country_currency || "AED",
      });

      const monthData = bundle.summary.months.find((row) => row.month === body.billingMonth);
      if (!monthData || !monthData.billable) {
        return { error: "EMPTY_MONTH" as const };
      }

      const goodsSet = [...new Set(monthData.movements.map((mv) => mv.goodsName).filter((x) => x && x !== "—"))];
      const unitSet = [...new Set(monthData.movements.map((mv) => mv.unit).filter((x) => x && x !== "UNIT"))];

      return await createOrReuseMonthlyInvoice(sql, {
        warehouseId: body.warehouseId,
        billingMonth: body.billingMonth,
        lotKey: body.lotKey || "",
        userId: session.userId,
        warehouseName: warehouse.warehouse_name,
        warehouseFullName: warehouse.full_address || warehouse.warehouse_name,
        warehouseAccountNo: warehouse.account_no,
        warehouseBranch: [warehouse.main_branch_name, warehouse.city_branch_name].filter(Boolean).join(" · "),
        billToName: body.billToName || warehouse.company_name || "DAMAAN GENERAL TRADING L.L.C",
        billToAccount: body.billToAccount || warehouse.account_no || "",
        lotNo: body.lotNo || body.lotKey || "",
        goodsName: body.goodsName || goodsSet.join(", "),
        unit: unitSet[0] || "BOX",
        rates: bundle.rates,
        monthData,
      });
    });

    if (!result) return apiError("NOT_FOUND", "Warehouse not found or access denied", 404);
    if ("error" in result && result.error === "EMPTY_MONTH") {
      return apiError("EMPTY_MONTH", "Only months with movements or stock balances can be invoiced.", 422);
    }
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
