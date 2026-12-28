import { redirect } from "next/navigation";
import type { Route } from "next";
import { getCurrentErpSession } from "@/lib/auth/session";
import type { DashboardRole } from "@/lib/dashboard/layout";
import { readDashboardLayout } from "@/lib/dashboard/layout-store";
import { DashboardLayoutSettings } from "./dashboard-layout-settings";

/** Server part of the four Dashboard … Setting pages: Super Admin only, reads the saved layout before paint. */
export async function DashboardLayoutSettingsPage({ role }: { role: DashboardRole }) {
  const session = await getCurrentErpSession();
  if (!session) redirect("/auth/login");
  if (!session.isSuperAdmin) redirect("/dashboard/settings" as Route);
  const initial = await readDashboardLayout(role);
  return <DashboardLayoutSettings role={role} initial={initial} />;
}
