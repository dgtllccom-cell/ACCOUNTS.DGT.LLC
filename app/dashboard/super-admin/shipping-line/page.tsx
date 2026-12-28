import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentErpSession } from "@/lib/auth/session";
import { ShippingLineDashboardView } from "@/features/dashboard/components/shipping-line-dashboard-view";
import { loadShippingLineDashboard } from "@/lib/dashboard/shipping-line-data";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "sldash.title", "Shipping Line Dashboard") };
}
export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Shipping Line dashboard, all countries (owner design 28 Dec 2026): live figures from lib/dashboard/shipping-line-data.ts,
 * blocks / order / width from Settings → Dashboard Shipping Line Setting (lib/dashboard/layout.ts).
 */
export default async function SuperAdminShippingLinePage() {
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login" as Route);

  const isSuperAdmin = session.isSuperAdmin;
  const isShippingSuperAdmin = session.roles.includes("shipping_super_admin") || session.roles.includes("global_operations_admin");
  if (!isSuperAdmin && !isShippingSuperAdmin) redirect("/dashboard" as Route);

  const [data, layout] = await Promise.all([
    loadShippingLineDashboard({ level: "all", countryId: null, cityBranchId: null, countryBranchId: null }),
    readDashboardLayout("shipping_line")
  ]);

  return (
    <div className="w-full text-foreground">
      <ShippingLineDashboardView data={data} layout={layout} isSuperAdmin={isSuperAdmin} />
    </div>
  );
}
