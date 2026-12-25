"use client";

import Link from "next/link";
import { Workflow } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

import { demoWhiteBtn } from "@/components/design/demo-kit";
/**
 * Small translated entry-point button linking the (legacy, static-English)
 * Branch Management landing page to the new live Organization Chart.
 * Isolated as its own client component so this one link can stay reactive
 * to language switches without converting the whole legacy page to i18n.
 */
export function OrgChartLink() {
  const lang = useActiveLanguage();
  return (
    <Link
      href="/dashboard/branch-management/org-chart"
      className={demoWhiteBtn}
    >
      <Workflow className="h-3.5 w-3.5" aria-hidden />
      {t(lang, "nav.branch_org_chart", "Organization Chart")}
    </Link>
  );
}
