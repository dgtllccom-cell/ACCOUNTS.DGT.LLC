"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { VipRegisterEmployeeView } from "@/features/general-office/components/vip-register-employee-view";
import { ShareFormsTab } from "@/features/general-office/components/share-forms-tab";
import { GeneralOfficeLoadingSkeleton } from "@/features/general-office/components/general-office-skeleton";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { HrLeaveAttendanceView } from "@/features/hrm/components/hr-leave-attendance-view";

function GeneralOfficeEmployeeContent() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const lang = useActiveLanguage();

  // Sidebar "Attendance" / "Leave Management" links (employees?tab=attendance|leave) open the Attendance & Leave page's own view.
  if (tab === "attendance" || tab === "leave") {
    return <HrLeaveAttendanceView key={tab} lang={lang} initialView={tab} />;
  }

  if (tab === "share-forms") {
    return (
      <div className="space-y-6">
        <ShareFormsTab lang={lang} />
      </div>
    );
  }

  return <VipRegisterEmployeeView />;
}

export default function GeneralOfficeEmployeePage() {
  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6">
      <Suspense fallback={<GeneralOfficeLoadingSkeleton />}>
        <GeneralOfficeEmployeeContent />
      </Suspense>
    </div>
  );
}
