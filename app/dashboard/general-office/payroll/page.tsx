import { requireErpSession } from "@/lib/auth/session";
import { PayrollTickRegister } from "@/features/hrm/components/payroll-tick-register";

export const dynamic = "force-dynamic";

export const metadata = { title: "Payroll & Salary Slips — HRM" };

export default async function PayrollRunsPage() {
  const session = await requireErpSession();
  return <PayrollTickRegister lang={session.preferredLanguage ?? "en"} />;
}
