/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { listPayrollCompliance } from "@/lib/services/hr-payroll-compliance-service";
import { payrollErrorResponse } from "@/lib/hr/payroll-api-errors";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

/**
 * Payroll Compliance (country-neutral): per country in the caller's scope, the payroll compliance checklist. Read only.
 * Without hr_country_rules (migration 20261302 pending) it answers 200 with the built-in starting values and rulesTableReady=false.
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
  try {
    const { scope } = await guardHr("read");
    const res = await listPayrollCompliance(scope);
    let countries: any[] = res.countries;
    try {
      countries = await localizeJoinedNames<any>(countries, lang, [{ idField: "countryId", nameField: "countryName", table: "countries" }]);
    } catch {
      // keep original names
    }
    return apiOk({
      countries,
      rulesTableReady: res.rulesTableReady,
      notReadyMessage: res.rulesTableReady ? null : t(lang, "pcomp.rules_not_ready", "Country rules are not installed on this database yet — built-in starting values are shown."),
    });
  } catch (error) {
    return payrollErrorResponse(error, lang) ?? handleApiError(error);
  }
}
