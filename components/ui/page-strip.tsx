"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { DemoTopBar } from "@/components/design/demo-kit";

/**
 * The one thin top strip every restyled page shares — now the demo-kit top bar (owner-approved design, 25 Dec 2026):
 * Back button, page title (+ optional subtitle on the second line), then page controls (search, filters, main button,
 * Actions, Sort) in the right slot. No breadcrumb. Layout only: all behaviour stays in the page that uses it.
 */
export function PageStrip({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  const router = useRouter();
  const lang = useActiveLanguage();
  return (
    <div data-page-chrome className="no-print">
      <DemoTopBar
        testId="page-strip"
        title={title}
        onBack={() => router.back()}
        backLabel={t(lang, "common.back", "Back")}
        below={subtitle ? <p className="m-0 break-words text-xs font-medium text-indigo-100">{subtitle}</p> : undefined}
      >
        {children}
      </DemoTopBar>
    </div>
  );
}
