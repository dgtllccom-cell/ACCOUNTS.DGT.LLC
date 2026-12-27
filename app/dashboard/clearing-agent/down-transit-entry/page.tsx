"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CustomsEntryRegister } from "@/features/clearing-agent/components/customs-entry-register";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

// Clearing Agent: the customs work sent to this form; ?work= opens the entry of one order
function Entries() {
  return <CustomsEntryRegister lang={useActiveLanguage()} form="down_transit" openWork={useSearchParams().get("work")} />;
}

export default function CustomsEntryPage() {
  return <Suspense><Entries /></Suspense>;
}
