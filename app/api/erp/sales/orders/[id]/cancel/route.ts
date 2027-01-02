import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { writeAuditLog } from "@/lib/api/supabase";
import { withLocalPg } from "@/lib/db/local-postgres";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { cancelPostedSale } from "@/lib/sales/cancel-posted-sale";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ id: uuidSchema });
const bodySchema = z.object({ reason: z.string().trim().min(3, "Enter the reason for cancelling this bill.").max(500) });
const CANCEL_ROLES = new Set(["super_admin", "business_super_admin", "country_admin", "main_branch_admin", "city_branch_admin"]);

/**
 * Cancel a posted Local Sales bill with a full reversal (owner rule 2-Jan-2027). Admins only; the ledger entries are reversed,
 * receipts cancelled, lot stock returned and the bill marked cancelled in one transaction. Sales Booking bills are not handled here.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = paramsSchema.parse(await context.params);
    const { reason } = bodySchema.parse(await request.json());
    const roles: string[] = session.roles ?? [];
    if (!roles.some((r) => CANCEL_ROLES.has(r))) {
      throw new ApiClientError("Only an admin can cancel a posted bill.", { status: 403, code: "FORBIDDEN" });
    }
    const result = await withLocalPg((sql: any) => sql.begin(async (tx: any) => {
      const [order] = await tx`select id, country_id, country_branch_id, city_branch_id, form_data from public.sales_orders where id = ${id}::uuid and deleted_at is null`;
      if (!order) throw new ApiClientError("Sales bill not found.", { status: 404, code: "NOT_FOUND" });
      authorizeApiScope(session, { resource: "sales", action: "delete", countryId: order.country_id, countryBranchId: order.country_branch_id, cityBranchId: order.city_branch_id });
      if (!isLocalSalesFormData(order.form_data)) {
        throw new ApiClientError("Only Local Sales bills can be cancelled here.", { status: 409, code: "NOT_LOCAL_SALE" });
      }
      return cancelPostedSale(tx, { salesOrderId: id, userId: session.userId, reason });
    }));
    if (!result) throw new Error("The bill was not cancelled.");
    await writeAuditLog({ action: "delete", entityTable: "sales_orders", entityId: id, before: null, after: { cancelled: true, reason, ...result }, ipAddress: request.headers.get("x-forwarded-for") ?? null });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
