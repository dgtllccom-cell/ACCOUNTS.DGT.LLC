import { requireErpSession } from "@/lib/auth/session";
import { DepartmentsDesignationsView } from "@/features/hrm/components/departments-designations-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Departments & Designations — HRM" };

export default async function DesignationsPage() {
  await requireErpSession();
  return <DepartmentsDesignationsView initialKind="designation" />;
}
