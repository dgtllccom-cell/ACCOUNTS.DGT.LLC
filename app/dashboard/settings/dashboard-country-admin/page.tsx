import { DashboardLayoutSettingsPage } from "@/features/dashboard/components/dashboard-layout-settings-page";

export const metadata = { title: "Dashboard Setting" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <DashboardLayoutSettingsPage role="country_admin" />;
}
