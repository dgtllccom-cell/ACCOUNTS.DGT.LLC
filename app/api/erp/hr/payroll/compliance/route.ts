/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { guardHr } from "@/lib/services/hr-api";
import { listPayrollCompliance } from "@/lib/services/hr-payroll-compliance-service";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

/** Payroll Compliance (country-neutral): per country in the caller's scope, the payroll compliance checklist. Read only. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const { scope } = await guardHr("read");
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));
    let countries: any[] = await listPayrollCompliance(scope);
    try {
      countries = await localizeJoinedNames<any>(countries, lang, [{ idField: "countryId", nameField: "countryName", table: "countries" }]);
    } catch {
      // keep original names
    }
    return apiOk({ countries });
  } catch (error) {
    return handleApiError(error);
  }
}
