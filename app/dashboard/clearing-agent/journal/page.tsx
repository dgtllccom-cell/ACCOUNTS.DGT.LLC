"use client";

import { ClearingJournal } from "@/features/clearing-agent/components/clearing-journal";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Clearing Journal: every customer order by its serials, with the step it is at (super admin, country and branch each see their own)
export default function ClearingJournalPage() {
  return <ClearingJournal lang={useActiveLanguage()} view="journal" />;
}
