import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { assertNotShippingOnly } from "@/lib/permissions/shipping-explicit-gate";
import { authorizeApiScope, recordInSessionScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { parseJsonish } from "@/lib/stock-journal/model";
import { loadPsStockJournalEndpoint } from "@/lib/services/ps-stock-journal-service";
import { loadSaleInvoiceTypes } from "@/lib/services/sale-invoice-types";
import type { PsStockStatusFilter } from "@/lib/stock/ps-journal-model";

export const dynamic = "force-dynamic";

const STATUS_VALUES = ["", "available", "partial", "sold_out", "negative", "in_transit", "not_loaded"] as const;

const querySchema = z.object({
  mode: z.enum(["ps_journal", "booking_stock", "local_purchase_stock"]).default("ps_journal"),
  countryId: uuidSchema.optional(),
  branchId: z.string().trim().max(80).optional(),
  warehouseId: uuidSchema.optional(),
  goods: z.string().trim().max(180).optional(),
  origin: z.string().trim().max(120).optional(),
  lot: z.string().trim().max(160).optional(),
  purchaseBill: z.string().trim().max(140).optional(),
  salesBill: z.string().trim().max(140).optional(),
  blNo: z.string().trim().max(140).optional(),
  containerNo: z.string().trim().max(140).optional(),
  stockStatus: z.enum(STATUS_VALUES).default(""),
  dateFrom: z.string().trim().max(20).optional(),
  dateTo: z.string().trim().max(20).optional(),
  lotKey: z.string().trim().max(200).optional(),
  lotSearch: z.string().trim().max(160).optional(),
  lotDateFrom: z.string().trim().max(20).optional(),
  lotDateTo: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(25),
});

const patchSaleInvoiceTypeSchema = z.object({
  salesOrderId: uuidSchema,
  invoiceTypeCode: z.string().trim().min(1).max(80),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertNotShippingOnly(session, "The purchase & sales stock report");
    const sp = request.nextUrl.searchParams;
    const rawParams = Object.fromEntries(
      [...sp.entries()].map(([k, v]) => [k, v === "" && k !== "stockStatus" ? undefined : v]),
    );
    const q = querySchema.parse(rawParams);
    const lang = await getRequestLanguage(sp.get("lang"));

    const payload = await loadPsStockJournalEndpoint(session, {
      mode: q.mode,
      filters: {
        countryId: q.countryId,
        branchId: q.branchId,
        warehouseId: q.warehouseId,
        goods: q.goods,
        origin: q.origin,
        lot: q.lot,
        purchaseBill: q.purchaseBill,
        salesBill: q.salesBill,
        blNo: q.blNo,
        containerNo: q.containerNo,
        stockStatus: q.stockStatus as PsStockStatusFilter,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
      },
      lotKey: q.lotKey,
      lotSearch: q.lotSearch,
      lotDateFrom: q.lotDateFrom,
      lotDateTo: q.lotDateTo,
      page: q.page,
      limit: q.limit,
      lang,
    });

    return apiOk(payload);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const body = patchSaleInvoiceTypeSchema.parse(await request.json());

    const types = await loadSaleInvoiceTypes({ includeInactive: false, lang, raw: true });
    const chosen = types.find(
      (t) => t.code.toLowerCase() === body.invoiceTypeCode.toLowerCase() || t.name.toLowerCase() === body.invoiceTypeCode.toLowerCase(),
    );
    if (!chosen) {
      throw new ApiClientError("Selected invoice type does not exist in the setup table.", {
        status: 422,
        code: "INVALID_INVOICE_TYPE",
      });
    }

    const updated = await withLocalPg(async (sql) => {
      const [order] = await sql`
        SELECT id::text AS id, country_id::text AS country_id, country_branch_id::text AS country_branch_id,
               city_branch_id::text AS city_branch_id, form_data
        FROM public.sales_orders
        WHERE id = ${body.salesOrderId}::uuid AND deleted_at IS NULL
        LIMIT 1
      `;
      if (!order) {
        throw new ApiClientError("Sales entry not found.", { status: 404, code: "NOT_FOUND" });
      }
      authorizeApiScope(session, {
        resource: "sales",
        action: "update",
        countryId: order.country_id ?? null,
        countryBranchId: order.country_branch_id ?? null,
        cityBranchId: order.city_branch_id ?? null,
      });
      if (!recordInSessionScope(session, order)) {
        throw new ApiClientError("You do not have permission to update this sales entry.", {
          status: 403,
          code: "FORBIDDEN",
        });
      }

      const fd = parseJsonish(order.form_data) || {};
      const form = fd.form && typeof fd.form === "object" ? fd.form : {};
      const nextFd = {
        ...fd,
        form: {
          ...form,
          invoiceType: chosen.name,
          invoiceTypeCode: chosen.code,
          invoiceDocType: chosen.doc_type,
        },
      };

      await sql`
        ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS invoice_type text
      `;
      await sql`
        UPDATE public.sales_orders
        SET invoice_type = ${chosen.code},
            form_data = ${sql.json(nextFd)},
            updated_at = now()
        WHERE id = ${body.salesOrderId}::uuid
      `;
      return {
        salesOrderId: body.salesOrderId,
        invoiceTypeCode: chosen.code,
        invoiceTypeName: chosen.name,
        docType: chosen.doc_type,
      };
    });

    return apiOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
