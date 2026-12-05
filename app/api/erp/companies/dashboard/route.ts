import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { getCompanyDashboard } from "@/lib/services/company-dashboard-service";

/** Company Setup dashboard: top cards, Branches & users, Where used — read-only and scoped to the caller's role. */
export async function GET() {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "companies", action: "read" });
    const data = await getCompanyDashboard(session);
    return apiOk(data ?? { branches: [], countries: [], totals: { companies: 0, branches: 0, users: 0, warehouses: 0, working: 0, notUsed: 0, timesUsed: 0, expiring30: 0 }, formTotals: {}, usage: [] });
  } catch (error) {
    return handleApiError(error);
  }
}
