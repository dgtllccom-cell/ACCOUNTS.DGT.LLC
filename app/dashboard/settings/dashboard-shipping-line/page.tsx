import { DashboardLayoutSettingsPage } from "@/features/dashboard/components/dashboard-layout-settings-page";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: t(lang, "dashk.setting.shipping_line", "Dashboard Shipping Line Setting") };
}
export const dynamic = "force-dynamic";

export default function Page() {
  return <DashboardLayoutSettingsPage role="shipping_line" />;
}
