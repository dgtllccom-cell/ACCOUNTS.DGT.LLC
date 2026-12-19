import { NextRequest } from "next/server";
import { uuidSchema } from "@/lib/api/erp-validation";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { t } from "@/lib/i18n/ui";
import { pickSalesReports, withSalesReports } from "@/lib/sales/booking-reports";
import { canEditTransferredPurchaseBooking } from "@/lib/services/purchase-booking-transfer-routing";
import { parseJsonish } from "@/lib/stock-journal/model";

/**
 * PATCH — the written reports of a sales booking that is already transferred. Administrators only. It changes the report
 * texts inside form_data.form and nothing else: goods, amounts, accounts, stock and the ledger posting stay as they are.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const id = uuidSchema.parse((await context.params).id);
    const reports = pickSalesReports(await request.json().catch(() => null));
    if (!Object.keys(reports).length) throw new ApiClientError(t(session.preferredLanguage, "pbrep.remark_save_failed", "Could not save. Please try again."), { status: 400, code: "NO_REPORT_TEXT" });
    if (!canEditTransferredPurchaseBooking(session)) throw new ApiClientError(t(session.preferredLanguage, "so.reports_admin_only", "Only an administrator can change the reports of a transferred booking."), { status: 403, code: "SALES_REPORT_EDIT_FORBIDDEN" });

    const result = await withLocalPg((sql) => sql.begin(async (tx) => {
      const [before] = await tx`select id, country_id, country_branch_id, city_branch_id, form_data from public.sales_orders where id = ${id}::uuid and deleted_at is null for update`;
      if (!before) throw new ApiClientError(t(session.preferredLanguage, "so.not_found", "Sales order not found"), { status: 404, code: "NOT_FOUND" });
      authorizeApiScope(session, { resource: "sales", action: "update", countryId: before.country_id, countryBranchId: before.country_branch_id, cityBranchId: before.city_branch_id });
      const saved = (parseJsonish(before.form_data) || {}) as Record<string, unknown>;
      const next = withSalesReports(saved, reports);
      await tx`update public.sales_orders set form_data = ${tx.json(next as never)}, updated_at = now() where id = ${id}::uuid`;
      return { before, old: pickSalesReports(saved.form) };
    }));
    if (!result) throw new ApiClientError(t(session.preferredLanguage, "pbrep.remark_save_failed", "Could not save. Please try again."), { status: 503, code: "DATABASE_UNAVAILABLE" });

    await writeRecordChangeHistory({
      recordTable: "sales_orders", recordId: id, action: "update_reports", actorId: session.userId,
      countryId: result.before.country_id, cityBranchId: result.before.city_branch_id, beforeData: result.old, afterData: reports,
    });
    return apiOk({ reports });
  } catch (error) {
    return handleApiError(error);
  }
}
