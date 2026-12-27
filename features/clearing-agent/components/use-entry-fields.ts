"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api/client";
import type { EntrySetup } from "@/lib/clearing/entry-fields";

/** The fields set in the Agent Entry Master Form; `null` while they are read. Without them the ERP's own fields are used. */
export function useEntrySetup(): EntrySetup | null {
  const [setup, setSetup] = useState<EntrySetup | null>(null);
  useEffect(() => { let live = true; apiGet<{ setup: EntrySetup }>("/api/erp/clearing-agent/entry-fields").then((d) => { if (live) setSetup(d.setup ?? {}); }).catch(() => { if (live) setSetup({}); }); return () => { live = false; }; }, []);
  return setup;
}
