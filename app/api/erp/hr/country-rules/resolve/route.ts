import type { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { getRequestLanguage } from "@/lib/i18n/server";
import { guardHr } from "@/lib/services/hr-api";
import { getHrCountryRules } from "@/lib/hr/country-rules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/erp/hr/country-rules/resolve?countryId=<uuid> | ?code=<ISO>
 * The effective HR rules for one country (the hr_country_rules row, or the safe default while that country has
 * none). Read-only; used by the employee form to pre-fill leave, duty time and working days.
 * The rules hold codes / numbers only (no translatable record text); the language is resolved for the contract.
 */
export async function GET(request: NextRequest) {
  try {
    await guardHr("read");
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    const sp = request.nextUrl.searchParams;
    const key = sp.get("countryId")?.trim() || sp.get("code")?.trim() || "";
    const rules = await getHrCountryRules(key);
    return apiOk({ rules, lang });
  } catch (error) {
    return handleApiError(error);
  }
}
