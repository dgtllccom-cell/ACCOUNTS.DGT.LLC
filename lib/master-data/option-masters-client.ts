"use client";

import { useCallback, useEffect, useState } from "react";

export type OptionKind =
  | "quantity_name"
  | "divide_type"
  | "price_type"
  | "quality_detail"
  | "payment_condition"
  | "payment_method"
  | "send_receive_term"
  | "ship_type"
  | "truck_name"
  | "print_currency"
  // Sales Booking lists (lib/sales/booking-options.ts); the form shows its built-in choices while a list is empty
  | "sales_payment_type"
  | "sales_payment_method"
  | "sales_payment_condition"
  | "container_type"
  | "container_size"
  | "sales_unit";
export type OptionMaster = { id?: string; kind: OptionKind; code: string; name: string; kgPerUnit: number | null; isSystem?: boolean; isActive?: boolean };

/** Used only while the master is loading or unreachable, so a form is never left without choices. */
export const FALLBACK_OPTIONS: Record<OptionKind, OptionMaster[]> = {
  quantity_name: ["BAGS", "CARTONS", "Loose", "KGS", "Ton", "PCS", "Dozen", "Box", "Pallet"].map((c) => ({ kind: "quantity_name", code: c, name: c, kgPerUnit: null })),
  divide_type: [
    { kind: "divide_type", code: "D/KGs", name: "Kg", kgPerUnit: 1 },
    { kind: "divide_type", code: "D/LBs", name: "Lb", kgPerUnit: null },
    { kind: "divide_type", code: "D/Maund", name: "Maund", kgPerUnit: 40 },
    { kind: "divide_type", code: "D/Ton", name: "Ton", kgPerUnit: 1000 },
    { kind: "divide_type", code: "D/Pack", name: "Pack", kgPerUnit: null },
  ],
  price_type: ["P/KGs", "P/MT", "P/Qty", "P/LBs"].map((c) => ({ kind: "price_type", code: c, name: c, kgPerUnit: null })),
  quality_detail: [],
  payment_condition: ["Cash", "Credit", "Advance + Balance", "LC"].map((c) => ({ kind: "payment_condition", code: c, name: c, kgPerUnit: null })),
  payment_method: ["Cash", "Bank", "Cheque", "Hawala"].map((c) => ({ kind: "payment_method", code: c, name: c, kgPerUnit: null })),
  send_receive_term: ["FOB", "CIF", "CFR", "EXW", "DDP"].map((c) => ({ kind: "send_receive_term", code: c, name: c, kgPerUnit: null })),
  ship_type: ["By Road", "By Sea", "By Air", "By Road and By Sea", "Local Market"].map((c) => ({ kind: "ship_type", code: c, name: c, kgPerUnit: null })),
  truck_name: ["Trailer 40FT", "Trailer 20FT", "Container Truck", "Reefer Truck", "Local Pickup"].map((c) => ({ kind: "truck_name", code: c, name: c, kgPerUnit: null })),
  print_currency: ["USD", "AED", "PKR", "AFN", "IRR", "SAR"].map((c) => ({ kind: "print_currency", code: c, name: c, kgPerUnit: null })),
  sales_payment_type: [],
  sales_payment_method: [],
  sales_payment_condition: [],
  container_type: [],
  container_size: [],
  sales_unit: [],
};

const cache = new Map<OptionKind, Promise<OptionMaster[]>>();

export async function fetchOptionMasters(kind: OptionKind, force = false): Promise<OptionMaster[]> {
  if (!force && cache.has(kind)) return cache.get(kind)!;
  const p = fetch(`/api/erp/master-data/option-masters?kind=${kind}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const list = j?.data?.options ?? j?.options;
      return Array.isArray(list) && list.length ? (list as OptionMaster[]) : FALLBACK_OPTIONS[kind];
    })
    .catch(() => FALLBACK_OPTIONS[kind]);
  cache.set(kind, p);
  return p;
}

/** Saves a value typed on a form into the shared master (or returns the existing one). Returns null when it could not be saved. */
export async function addOptionMaster(kind: OptionKind, name: string, kgPerUnit?: number | null, code?: string): Promise<OptionMaster | null> {
  try {
    const res = await fetch("/api/erp/master-data/option-masters", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name, code: code ?? name, kgPerUnit: kgPerUnit ?? null }),
    });
    const j = await res.json().catch(() => null);
    const opt = j?.data?.option ?? j?.option;
    if (!res.ok || !opt) return null;
    cache.delete(kind);
    return opt as OptionMaster;
  } catch {
    return null;
  }
}

export function useOptionMasters(kind: OptionKind) {
  const [options, setOptions] = useState<OptionMaster[]>(FALLBACK_OPTIONS[kind]);
  const reload = useCallback(() => { void fetchOptionMasters(kind, true).then(setOptions); }, [kind]);
  useEffect(() => {
    let live = true;
    void fetchOptionMasters(kind).then((l) => { if (live) setOptions(l); });
    return () => { live = false; };
  }, [kind]);
  return { options, reload };
}
