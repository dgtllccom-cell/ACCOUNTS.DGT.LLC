import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { assertNotShippingOnly } from "@/lib/permissions/shipping-explicit-gate";
import { getRequestLanguage } from "@/lib/i18n/server";
import {
  loadLotEntryDocumentPayload,
  loadLotStockStatement,
} from "@/lib/services/lot-stock-statement-service";

export const dynamic = "force-dynamic";

const statementQuerySchema = z.object({
  lotKey: z.string().trim().min(1).max(240).optional(),
  countryId: uuidSchema.optional(),
  branchId: z.string().trim().max(80).optional(),
  entryKind: z.enum(["purchase_booking", "local_purchase", "sales_order"]).optional(),
  entryId: uuidSchema.optional(),
  loadingId: uuidSchema.optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    assertNotShippingOnly(session, "The purchase & sales stock report");
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));

    const rawParams = Object.fromEntries(
      [...sp.entries()].map(([k, v]) => [k, v === "" ? undefined : v]),
    );
    const q = statementQuerySchema.parse(rawParams);

    if (q.entryKind && q.entryId) {
      const docPayload = await loadLotEntryDocumentPayload(session, {
        entryKind: q.entryKind,
        entryId: q.entryId,
        loadingId: q.loadingId ?? null,
        lang,
      });
      return apiOk({ mode: "entry_document" as const, ...docPayload });
    }

    if (!q.lotKey) {
      throw new Error("lotKey is required when not requesting an entry document.");
    }

    const statement = await loadLotStockStatement(session, {
      lotKey: q.lotKey,
      countryId: q.countryId,
      branchId: q.branchId,
      lang,
    });

    return apiOk({ mode: "lot_statement" as const, statement });
  } catch (error) {
    return handleApiError(error);
  }
}
