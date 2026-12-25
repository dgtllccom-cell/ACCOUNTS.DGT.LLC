"use client";

import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import type { ReactNode } from "react";
import { DemoTopBar } from "@/components/design/demo-kit";

/**
 * Shared eyebrow + title + description header used by many simple dashboard
 * pages. One translated component instead of each server page hard-coding
 * its own English copy (CLAUDE.md shared-solution rule).
 */
export function DashboardPageHeader({
  eyebrowKey,
  eyebrowFallback,
  titleKey,
  titleFallback,
  descKey,
  descFallback,
  icon,
}: {
  eyebrowKey?: string;
  eyebrowFallback?: string;
  titleKey: string;
  titleFallback: string;
  descKey?: string;
  descFallback?: string;
  icon?: ReactNode;
}) {
  const lang = useActiveLanguage();
  const eyebrow = eyebrowKey && eyebrowFallback ? t(lang, eyebrowKey as never, eyebrowFallback) : null;
  const desc = descKey && descFallback ? t(lang, descKey as never, descFallback) : null;
  // Thin demo top bar (owner-approved design): title + chip, the description on the same bar in small text.
  return (
    <DemoTopBar
      title={t(lang, titleKey as never, titleFallback)}
      icon={icon}
      chips={eyebrow ? [eyebrow] : undefined}
      below={desc ? <p className="m-0 text-xs font-medium text-indigo-100">{desc}</p> : undefined}
    />
  );
}
