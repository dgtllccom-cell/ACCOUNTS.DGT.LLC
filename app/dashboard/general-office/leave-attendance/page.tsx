import { requireErpSession } from "@/lib/auth/session";
import { HrLeaveAttendanceView, type AttendanceView } from "@/features/hrm/components/hr-leave-attendance-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Leave & Attendance — HRM" };

const VIEWS: AttendanceView[] = ["attendance", "leave", "balances", "devices", "leave_types", "shifts", "holidays", "corrections"];

export default async function LeaveAttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireErpSession();
  const sp = await searchParams;
  const v = String(sp?.view ?? sp?.tab ?? "");
  const initialView = (VIEWS as string[]).includes(v) ? (v as AttendanceView) : "attendance";
  return <HrLeaveAttendanceView lang={session.preferredLanguage ?? "en"} initialView={initialView} />;
}
