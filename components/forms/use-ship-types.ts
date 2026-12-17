"use client";

import { useCallback, useEffect, useState } from "react";
import type { ShipRoute } from "@/lib/purchases/booking-steps";
import type { ShipTypeEntry } from "@/lib/purchases/ship-type-library";

const URL = "/api/erp/settings/ship-types";
const CHANGED = "erp-ship-types";

async function call(url: string, init?: RequestInit): Promise<ShipTypeEntry[]> {
  const res = await fetch(url, { cache: "no-store", credentials: "same-origin", ...init });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.ok === false) throw new Error(json?.error?.message || "");
  const entries = Array.isArray(json?.data?.entries) ? json.data.entries : [];
  if (init?.method) window.dispatchEvent(new CustomEvent(CHANGED, { detail: entries }));
  return entries;
}

/** The loading types saved in Settings. A type added anywhere shows at once in every open form. */
export function useShipTypes() {
  const [entries, setEntries] = useState<ShipTypeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let gone = false;
    call(URL).then((list) => { if (!gone) setEntries(list); }).catch(() => {}).finally(() => { if (!gone) setLoading(false); });
    const changed = (event: Event) => setEntries((event as CustomEvent<ShipTypeEntry[]>).detail);
    window.addEventListener(CHANGED, changed);
    return () => { gone = true; window.removeEventListener(CHANGED, changed); };
  }, []);
  const add = useCallback((type: ShipRoute) => call(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: type.name, modes: type.modes, transit: type.transit }) }), []);
  const remove = useCallback((id: string) => call(`${URL}?id=${encodeURIComponent(id)}`, { method: "DELETE" }), []);
  return { entries, loading, add, remove };
}
