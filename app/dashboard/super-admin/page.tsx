import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentErpSession } from "@/lib/auth/session";
import { dashboardByRole } from "@/lib/permissions/enterprise-roles";
import { SuperAdminDashboardLiveRefresh } from "@/features/dashboard/components/super-admin-dashboard-live-refresh";
import { SuperAdminDashboardView } from "@/features/dashboard/components/super-admin-dashboard-view";
import { loadSuperAdminDashboard } from "@/lib/dashboard/super-admin-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "sadash.title", "Super Admin Dashboard") };
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Super Admin dashboard (owner design 28 Dec 2026): live figures from lib/dashboard/super-admin-data.ts, blocks / order / width
 * from Settings → Dashboard Super Admin Setting (lib/dashboard/layout.ts).
 */
export default async function SuperAdminDashboardPage() {
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  if (!session.isSuperAdmin) {
    const role = session.roles?.[0];
    const target = role ? dashboardByRole[role] : null;
    const fallbackTarget =
      target && target !== "/dashboard/super-admin" && target !== "/dashboard" ? target : "/dashboard/country";
    redirect(fallbackTarget as Route);
  }

  const [data, layout] = await Promise.all([loadSuperAdminDashboard(session), readDashboardLayout("super_admin")]);

  return (
    <div className="w-full text-foreground">
      <SuperAdminDashboardLiveRefresh />
      <SuperAdminDashboardView data={data} layout={layout} />
    </div>
  );
}
