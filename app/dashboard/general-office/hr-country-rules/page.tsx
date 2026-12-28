import { requireErpSession } from "@/lib/auth/session";
import { HrCountryRulesView } from "@/features/hrm/components/hr-country-rules-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "HR Country Rules — HRM" };

export default async function HrCountryRulesPage() {
  const session = await requireErpSession();
  return <HrCountryRulesView lang={session.preferredLanguage ?? "en"} />;
}
