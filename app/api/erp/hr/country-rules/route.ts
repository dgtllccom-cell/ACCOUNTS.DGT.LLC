import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { hrCountryRulesService } from "@/lib/services/hr-country-rules-service";
import type { ErpSession } from "@/lib/auth/session";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Who may edit: Super Admin (any country) and Country / HR admins for the countries in their own scope. */
const RULE_EDIT_ROLES = new Set(["country_admin", "hr_admin"]);
function canEditRules(session: ErpSession): boolean {
  return Boolean(session.isSuperAdmin || (session.roles ?? []).some((r) => RULE_EDIT_ROLES.has(r)));
}

const band = z.object({ from_years: z.number().min(0), to_years: z.number().min(0).nullable(), days_per_year: z.number().min(0).max(366) });
const step = z.object({ up_to_years: z.number().min(0), factor: z.number().min(0).max(1) });
const ruleSchema = z.object({
  basis: z.enum(["basic", "gross"]).optional(),
  month_days: z.number().min(1).max(31).optional(),
  min_service_years: z.number().min(0).max(50).optional(),
  pro_rata: z.boolean().optional(),
  cap_months: z.number().min(0).max(1200).nullable().optional(),
  bands: z.array(band).max(10),
  resignation_scale: z.array(step).max(10).optional(),
  reason_factors: z.record(z.string(), z.number().min(0).max(1)).optional(),
});
const timeStr = z.string().regex(/^\d{2}:\d{2}$/).nullable().optional();
const putSchema = z.object({
  countryId: z.string().uuid(),
  work_week_days: z.number().min(0.5).max(7),
  daily_hours: z.number().min(0.5).max(24),
  duty_from: timeStr,
  duty_to: timeStr,
  annual_leave_days: z.number().min(0).max(365),
  sick_leave_days: z.number().min(0).max(365),
  probation_months: z.number().min(0).max(24),
  gratuity_rule: ruleSchema,
  payroll_compliance: z.array(z.string().trim().min(1).max(60)).max(20),
  currency: z.string().trim().max(10).nullable().optional(),
  kyc_document_types: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  notes: z.string().max(2000).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { session, scope } = await guardHr("read");
    const { rows, tableMissing } = await hrCountryRulesService.list(scope);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    let out = rows;
    try {
      out = await localizeJoinedNames(rows, lang, [{ idField: "country_id", nameField: "country_name", table: "countries" }]);
    } catch {
      // keep original names
    }
    return apiOk({ rows: out, tableMissing, canEdit: canEditRules(session) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { session, scope } = await guardHr("write");
    if (!canEditRules(session)) throw new ErpPermissionError("Only a Super Admin or a Country / HR admin can change HR country rules.");
    const body = putSchema.parse(await request.json());
    const { countryId, ...data } = body;
    const saved = await hrCountryRulesService.upsert(countryId, data, session.userId, scope);
    return apiOk({ saved });
  } catch (error) {
    return handleApiError(error);
  }
}
