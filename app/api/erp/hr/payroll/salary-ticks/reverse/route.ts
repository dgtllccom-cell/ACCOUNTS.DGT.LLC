import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { hasRolePermission } from "@/lib/permissions/middleware";
import { hrPayrollTickService } from "@/lib/services/hr-payroll-tick-service";
import { canPostSalaryTick } from "@/lib/hr/payroll-tick-model";
import { payrollErrorResponse, payrollMessage } from "@/lib/hr/payroll-api-errors";
import { getRequestLanguage } from "@/lib/i18n/server";

/** Un-tick: a controlled contra entry in the Business Roznamcha (DR employee / CR expense). Nothing is deleted. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const schema = z.object({ postingId: z.string().uuid(), reason: z.string().trim().max(500) });

export async function POST(request: NextRequest) {
  const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
  try {
    const { session, scope } = await guardHr("write");
    if (!canPostSalaryTick({ isSuperAdmin: session.isSuperAdmin, hrWrite: true, roznamchaPost: hasRolePermission(session, "roznamcha", "post") })) {
      return apiError("PAYROLL_NOT_ALLOWED", payrollMessage(lang, "not_allowed"), 403);
    }
    const body = schema.parse(await request.json());
    if (body.reason.length < 3) return apiError("PAYROLL_REASON_REQUIRED", payrollMessage(lang, "reason_required"), 400);
    const res = await hrPayrollTickService.reverse(body.postingId, body.reason, session.userId, scope);
    if ("alreadyReversed" in res && res.alreadyReversed) return apiError("PAYROLL_ALREADY_REVERSED", payrollMessage(lang, "already_reversed"), 409);
    return apiOk(res);
  } catch (error) {
    return payrollErrorResponse(error, lang) ?? handleApiError(error);
  }
}
