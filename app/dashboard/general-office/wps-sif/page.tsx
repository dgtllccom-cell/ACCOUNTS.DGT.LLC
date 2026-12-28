import { requireErpSession } from "@/lib/auth/session";
import { PayrollComplianceView } from "@/features/hrm/components/payroll-compliance-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Payroll Compliance — HRM" };

export default async function PayrollCompliancePage() {
  const session = await requireErpSession();
  return <PayrollComplianceView lang={session.preferredLanguage ?? "en"} />;
}
