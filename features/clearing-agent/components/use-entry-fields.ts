"use client";

import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api/client";
import type { CountryCode } from "@/lib/clearing/customs-numbers";
import type { EntrySetup } from "@/lib/clearing/entry-fields";

/** The fields set in the Agent Entry Master Form; `null` while they are read. Without them the ERP's own fields are used. */
export function useEntrySetup(): EntrySetup | null {
  const [setup, setSetup] = useState<EntrySetup | null>(null);
  useEffect(() => { let live = true; apiGet<{ setup: EntrySetup }>("/api/erp/clearing-agent/entry-fields").then((d) => { if (live) setSetup(d.setup ?? {}); }).catch(() => { if (live) setSetup({}); }); return () => { live = false; }; }, []);
  return setup;
}

/** The countries with their code and currency; `null` while they are read. */
export function useCountryCodes(): CountryCode[] | null {
  const [list, setList] = useState<CountryCode[] | null>(null);
  useEffect(() => { let live = true; apiGet<{ countries?: Record<string, unknown>[] }>("/api/erp/locations/countries?all=true").then((d) => { if (live) setList((d.countries ?? []).map((c) => ({ id: String(c.id), name: String(c.name ?? ""), iso2: String(c.iso2 ?? "").toUpperCase(), currency: String(c.currency_code ?? "").toUpperCase() }))); }).catch(() => { if (live) setList([]); }); return () => { live = false; }; }, []);
  return list;
}
