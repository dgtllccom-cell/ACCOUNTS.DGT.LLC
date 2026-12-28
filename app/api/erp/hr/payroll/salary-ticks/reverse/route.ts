import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { hasRolePermission, ErpPermissionError } from "@/lib/permissions/middleware";
import { hrPayrollTickService } from "@/lib/services/hr-payroll-tick-service";
import { PayrollPostingBlocked, canPostSalaryTick } from "@/lib/hr/payroll-tick-model";

/** Un-tick: a controlled contra entry in the Business Roznamcha (DR employee / CR expense). Nothing is deleted. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const schema = z.object({ postingId: z.string().uuid(), reason: z.string().trim().min(3).max(500) });

export async function POST(request: NextRequest) {
  try {
    const { session, scope } = await guardHr("write");
    if (!canPostSalaryTick({ isSuperAdmin: session.isSuperAdmin, hrWrite: true, roznamchaPost: hasRolePermission(session, "roznamcha", "post") })) {
      throw new ErpPermissionError("Reversing salary postings is not permitted for this user.");
    }
    const body = schema.parse(await request.json());
    try {
      return apiOk(await hrPayrollTickService.reverse(body.postingId, body.reason, session.userId, scope));
    } catch (e) {
      if (e instanceof PayrollPostingBlocked) return apiError("BLOCKED", e.message, 400);
      throw e;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
