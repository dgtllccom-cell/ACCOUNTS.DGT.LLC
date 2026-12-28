/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, apiError, handleApiError } from "@/lib/api/response";
import { guardHr, hasHrRole } from "@/lib/services/hr-api";
import { hasRolePermission } from "@/lib/permissions/middleware";
import { hrPayrollTickService } from "@/lib/services/hr-payroll-tick-service";
import { canPostSalaryTick, currentPeriod, isValidPeriod } from "@/lib/hr/payroll-tick-model";
import { payrollErrorResponse, payrollMessage, payrollResultError } from "@/lib/hr/payroll-api-errors";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

/**
 * Payroll tick register (owner decision 28-Dec-2026).
 *   GET  ?period=YYYY-MM&countryId=…  → employees due that month in the caller's scope + posting state
 *   POST { period, employeeIds[] }    → tick: posts each salary to the Business Roznamcha (DR expense / CR employee)
 * Ticking needs an HR write role AND the Roznamcha post right; every employee is re-checked against the caller's scope.
 * Until migration 20261300 is installed the list still loads (postingsReady=false) and POST answers 503, translated.
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

const postSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  employeeIds: z.array(z.string().uuid()).min(1).max(500),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const lang = await getRequestLanguage(sp.get("lang"));
  try {
    const { session, scope } = await guardHr("read");
    const period = sp.get("period") || currentPeriod();
    if (!isValidPeriod(period)) return apiError("PAYROLL_INVALID_PERIOD", payrollMessage(lang, "invalid_period"), 400);
    const countryId = sp.get("countryId");
    const { rows, postingsReady } = await hrPayrollTickService.list(scope, period, { countryId: countryId && /^[0-9a-f-]{36}$/i.test(countryId) ? countryId : null });
    let out: any[] = rows;
    try {
      out = await localizeJoinedNames<any>(rows as any[], lang, [
        { idField: "countryId", nameField: "countryName", table: "countries" },
      ]);
    } catch {
      // keep original names
    }
    const canPost = canPostSalaryTick({
      isSuperAdmin: session.isSuperAdmin,
      hrWrite: hasHrRole(session, "write"),
      roznamchaPost: hasRolePermission(session, "roznamcha", "post"),
    });
    return apiOk({ period, rows: out, canPost, postingsReady, notReadyMessage: postingsReady ? null : payrollMessage(lang, "not_ready") });
  } catch (error) {
    return payrollErrorResponse(error, lang) ?? handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
  try {
    const { session, scope } = await guardHr("write");
    if (!canPostSalaryTick({ isSuperAdmin: session.isSuperAdmin, hrWrite: true, roznamchaPost: hasRolePermission(session, "roznamcha", "post") })) {
      return apiError("PAYROLL_NOT_ALLOWED", payrollMessage(lang, "not_allowed"), 403);
    }
    const body = postSchema.parse(await request.json());
    if (!(await hrPayrollTickService.isReady())) return apiError("PAYROLL_NOT_READY", payrollMessage(lang, "not_ready"), 503);
    const results: Array<Record<string, unknown>> = [];
    // one employee at a time, each in its own transaction — one blocked employee never stops the others
    for (const employeeId of [...new Set(body.employeeIds)]) {
      try {
        const r = await hrPayrollTickService.post(employeeId, body.period, session.userId, scope);
        results.push({ employeeId, ...r });
      } catch (e) {
        const err = payrollResultError(e, lang);
        if (err.status === 503) return apiError("PAYROLL_NOT_READY", err.message, 503);
        results.push({ employeeId, blocked: err.status < 500, error: err.status >= 500, reason: err.reason, message: err.message });
      }
    }
    const posted = results.filter((r) => r.posted).length;
    const already = results.filter((r) => r.alreadyPosted).length;
    const failed = results.length - posted - already;
    return apiOk({ period: body.period, posted, alreadyPosted: already, failed, results });
  } catch (error) {
    return payrollErrorResponse(error, lang) ?? handleApiError(error);
  }
}
