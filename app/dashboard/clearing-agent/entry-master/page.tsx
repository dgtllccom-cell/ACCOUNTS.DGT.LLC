"use client";

import { EntryMasterForm } from "@/features/clearing-agent/components/entry-master-form";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Clearing Agent: the fields of the four customs forms, set once for the whole ERP
export default function EntryMasterPage() {
  return <EntryMasterForm lang={useActiveLanguage()} />;
}
