"use client";

import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

import { DemoTopBar } from "@/components/design/demo-kit";
import { UserPlus } from "lucide-react";
/**
 * Shared "New Entry — Users — <kind>" page header. All 5 user-entry pages
 * (agent/staff/branch/country/super-admin) render the identical eyebrow +
 * title + description block — one translated component instead of 5
 * hard-coded copies (CLAUDE.md shared-solution rule).
 */
export function NewEntryUserHeader({
  titleKey,
  titleFallback,
  descKey,
  descFallback,
}: {
  titleKey: string;
  titleFallback: string;
  descKey: string;
  descFallback: string;
}) {
  const lang = useActiveLanguage();
  return (
    <DemoTopBar
      icon={<UserPlus />}
      title={t(lang, titleKey as never, titleFallback)}
      chips={[t(lang, "neu.new_entry", "New Entry")]}
      below={<p className="m-0 text-xs font-medium text-indigo-100">{t(lang, descKey as never, descFallback)}</p>}
    />
  );
}
