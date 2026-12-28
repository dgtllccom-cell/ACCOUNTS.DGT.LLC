"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { EmployeesDirectoryView } from "@/features/general-office/components/employees-directory-view";
import { ShareFormsTab } from "@/features/general-office/components/share-forms-tab";
import { GeneralOfficeLoadingSkeleton } from "@/features/general-office/components/general-office-skeleton";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

function GeneralOfficeEmployeeContent() {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const lang = useActiveLanguage();

  if (tab === "share-forms") {
    return (
      <div className="space-y-6">
        <ShareFormsTab lang={lang} />
      </div>
    );
  }

  return <EmployeesDirectoryView />;
}

export default function GeneralOfficeEmployeePage() {
  return (
    <div className="w-full px-2 py-3 sm:px-4 lg:px-6">
      <Suspense fallback={<GeneralOfficeLoadingSkeleton />}>
        <GeneralOfficeEmployeeContent />
      </Suspense>
    </div>
  );
}
