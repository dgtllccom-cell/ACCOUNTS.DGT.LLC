import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { DASHBOARD_CATALOGUE, dashboardRolesForSession, isDashboardRole } from "@/lib/dashboard/layout";
import { readDashboardLayout, writeDashboardLayout } from "@/lib/dashboard/layout-store";

export const dynamic = "force-dynamic";

/**
 * GET ?role=super_admin|country_admin|branch|shipping_line → { role, config, catalogue }
 * Super Admin reads any role; every other login only the dashboard(s) of its own role. Contract: lib/dashboard/layout.ts
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const role = request.nextUrl.searchParams.get("role");
    if (!isDashboardRole(role)) return apiError("INVALID_ROLE", "Unknown dashboard role.", 400);
    if (!dashboardRolesForSession(session).includes(role)) return apiError("FORBIDDEN", "This dashboard is not for your login.", 403);
    const config = await readDashboardLayout(role);
    return apiOk({ role, config, catalogue: DASHBOARD_CATALOGUE[role] });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PUT { role, order, hidden, sizes, theme } — Super Admin only. Values are cleaned against the role's catalogue. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only Super Admin can change dashboard settings.", 403);
    const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
    const role = body?.role;
    if (!isDashboardRole(role)) return apiError("INVALID_ROLE", "Unknown dashboard role.", 400);
    const config = await writeDashboardLayout(role, body, { userId: session.userId ?? null, name: session.fullName ?? null });
    return apiOk({ role, config });
  } catch (error) {
    return handleApiError(error);
  }
}
