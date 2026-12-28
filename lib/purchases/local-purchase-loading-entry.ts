/**
 * Local Purchase loading — the pure pieces shared by the Loading queue (features/purchases/components/
 * local-purchase-destination-queue-view.tsx) and the destination-stage API, so both sides count and validate the same way.
 *
 *  - localPurchaseLoadingStats: booked / loaded / remaining of a bill, read exactly as the API reads them
 *    (loading_details may be a JSON string; booked = numbers ?? quantity_kgs).
 *  - checkLocalPurchaseDestination: the server-side re-validation of the "Where will it go?" choice (never trust the client).
 *  - localPurchaseEntryDestinationFields: the extra keys of ONE stored entry (no schema change — they live in
 *    local_purchases.loading_details.entries[]). The entry's quantity is still counted ONCE toward "loaded".
 *
 * Nothing here touches the payment gate, the row lock or any stock table.
 */

import {
  destinationReference,
  parseDestination,
  validateDestination,
  type LoadingDestination,
} from "@/lib/loading/entry-model";
import { parseLoadingDetails } from "@/lib/purchases/local-purchase-destination";
import { remainingLocalPurchaseQuantity } from "@/lib/purchases/local-purchase-loading-rules";

const finite = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Booked / loaded / remaining of a Local Purchase row (snake_case or camelCase), as the destination-stage API computes them. */
export function localPurchaseLoadingStats(row: Record<string, any> | null | undefined) {
  const details = parseLoadingDetails(row?.loading_details ?? row?.loadingDetails);
  const entries: any[] = Array.isArray(details.entries) ? details.entries : [];
  const booked = finite(row?.numbers ?? row?.quantity_kgs ?? row?.quantityKgs ?? 0);
  let loaded = entries.reduce((sum, e) => sum + finite(e?.loadedQuantity ?? 0), 0);
  // A bill marked completed by the old "Mark Loaded" action has no entries: it is fully loaded.
  if (entries.length === 0 && String(row?.loading_status ?? row?.loadingStatus ?? "") === "completed") loaded = booked;
  return { booked, loaded, remaining: remainingLocalPurchaseQuantity(booked, loaded), entries };
}

/** What the loading is for (owner, 28-Dec-2026): the first question of a local loading. An attribute of the entry, never a second quantity. */
export const LOADING_KINDS = ["warehouse", "truck", "export", "transit"] as const;
export type LoadingKind = (typeof LOADING_KINDS)[number];
/** The words kept with an entry or an unfinished loading, only when they are written. */
export function loadingExtras(e: { loadingKind?: LoadingKind; fromWarehouse?: string; transportCompany?: string } | null | undefined): Record<string, string> {
  return Object.fromEntries((["loadingKind", "fromWarehouse", "transportCompany"] as const).map((k) => [k, String(e?.[k] ?? "").trim()]).filter(([, v]) => v));
}
/** Loadings that were saved to finish later (yellow). They are never part of `entries`, so nothing counts them as loaded. */
export function localPurchaseDrafts(row: Record<string, any> | null | undefined): any[] {
  const list = parseLoadingDetails(row?.loading_details ?? row?.loadingDetails).drafts;
  return Array.isArray(list) ? list : [];
}

/** One line of a bill's loadings as every window shows it: what, which truck, whose, to where, how much, and whether it is finished. */
export type LocalLoadingLine = {
  id: string; no: string; date: string; kind: LoadingKind | ""; truckNo: string; truckName: string; registered: boolean; company: string; driver: string; mobile: string;
  from: string; destination: LoadingDestination | null; quantity: number; gross: number | null; net: number | null; draft: boolean; by: string;
};
export function localLoadingLines(row: Record<string, any> | null | undefined): LocalLoadingLine[] {
  const { entries } = localPurchaseLoadingStats(row), word = (v: unknown) => { const x = String(v ?? "").trim(); return x === "—" || x === "-" ? "" : x; };
  const line = (e: any, i: number, draft: boolean): LocalLoadingLine => {
    const destination = parseDestination(e?.destination), kg = (v: unknown) => (v == null || v === "" ? null : finite(v));
    return {
      id: String(e?.id ?? `${draft ? "d" : "e"}${i}`), no: word(e?.loadingNumber) || (draft ? "" : `L${i + 1}`), date: word(e?.loadingDate).slice(0, 10), kind: LOADING_KINDS.includes(e?.loadingKind) ? e.loadingKind : destination?.kind === "export" ? "export" : word(e?.truckNo) ? "truck" : "",
      truckNo: word(e?.truckNo), truckName: word(e?.truckName), registered: Boolean(word(e?.truckId)), company: word(e?.transportCompany), driver: word(e?.driverName), mobile: word(e?.driverMobile ?? e?.driverPhone), from: word(e?.fromWarehouse), destination,
      quantity: finite(e?.loadedQuantity ?? 0), gross: kg(e?.grossWeight), net: kg(e?.netWeight), draft, by: word(e?.responsibleUser),
    };
  };
  return [...entries.map((e, i) => line(e, i, false)), ...localPurchaseDrafts(row).map((e, i) => line(e, i, true))];
}

const REASON: Record<string, string> = {
  "lent.err_required": "is required",
  "lent.err_mobile": "must be a valid mobile number",
  "lent.err_same_truck": "must be a different truck",
  "lent.err_date": "must be a valid date",
};

const FIELD: Record<string, string> = {
  "destination.kind": "destination",
  "warehouse.name": "warehouse name",
  "warehouse.mobile": "warehouse mobile",
  "shift.toTruckNo": "new truck number",
  "shift.toDriverMobile": "new driver mobile",
  "shift.date": "shift date",
  "export.mode": "export mode",
};

const fieldLabel = (key: string): string =>
  FIELD[key] ?? (key.startsWith("export.") ? `export ${key.slice(7).replace(/([A-Z])/g, " $1").toLowerCase()}` : key);

export type LocalPurchaseDestinationCheck = {
  /** false when the client sent no destination at all (a legacy caller): nothing to validate or store. */
  provided: boolean;
  /** the sanitised destination (unknown keys dropped) — the ONLY thing that may be stored */
  destination: LoadingDestination | null;
  ok: boolean;
  /** error key -> i18n key (lent.err_*), same keys the panel shows */
  errors: Record<string, string>;
  /** readable one-line English message for the API response */
  message: string;
};

/**
 * Re-validates the destination sent by the client with the SAME pure rules the panel used (validateDestination).
 * `truckNo` is the truck being loaded (a shift must go to ANOTHER truck).
 */
export function checkLocalPurchaseDestination(raw: unknown, ctx: { truckNo?: string } = {}): LocalPurchaseDestinationCheck {
  if (raw === undefined) return { provided: false, destination: null, ok: true, errors: {}, message: "" };
  const destination = parseDestination(raw);
  // Purchase loading: export details are optional here — they are completed when the Sale is made.
  const { ok, errors } = validateDestination(destination, { truckNo: ctx.truckNo, exportOptional: true, warehouseMobileOptional: true });
  const message = ok
    ? ""
    : `Loading destination is incomplete or invalid: ${Object.entries(errors)
        .map(([key, err]) => `${fieldLabel(key)} ${REASON[err] ?? "is invalid"}`)
        .join("; ")}.`;
  return { provided: true, destination: ok ? destination : null, ok, errors, message };
}

/** Reference of an export for the Warehouse Register's BL / container column (the old free-text field). */
function exportRegisterRef(dest: LoadingDestination): string {
  const f = dest.export?.fields ?? {};
  switch (dest.export?.mode) {
    case "sea": return f.containerNo || f.blNo || "";
    case "road": return f.gatePassNo || f.exportTruckNo || "";
    case "train": return f.wagonNo || f.trainNo || "";
    case "air": return f.awbNo || f.flightNo || "";
    default: return "";
  }
}

/** Where the goods are heading, for the entry's `route` text. */
function destinationPlace(dest: LoadingDestination | null): string {
  if (!dest) return "";
  if (dest.kind !== "export") return destinationReference(dest);
  const f = dest.export?.fields ?? {};
  switch (dest.export?.mode) {
    case "sea": return f.portOfUnloading || "";
    case "road": return f.destinationCountry || "";
    case "train": return f.toStation || "";
    case "air": return f.toAirport || "";
    default: return "";
  }
}

function transportSummary(dest: LoadingDestination): string {
  const ref = destinationReference(dest);
  if (dest.kind === "warehouse") {
    const w = dest.warehouse;
    return `To warehouse${w?.name ? ` · ${w.name}` : ""}${w?.mobile ? ` · ${w.mobile}` : ""}`;
  }
  if (dest.kind === "shift") {
    const s = dest.shift;
    return `Shifted to ${s?.toTruckNo ?? ""}${s?.toTruckName ? ` (${s.toTruckName})` : ""}${s?.toDriverMobile ? ` · ${s.toDriverMobile}` : ""}`;
  }
  return `Export by ${dest.export?.mode ?? ""}${ref ? ` · ${ref}` : ""}`;
}

/**
 * The destination-derived keys of ONE stored entry. They keep the Warehouse Register readable
 * (lib/stock/register-detail.ts reads blOrContainerNo / containerNo / blNo / transportDetails / warehouseName).
 * Without a destination (legacy caller) the old defaults are returned unchanged.
 */
export function localPurchaseEntryDestinationFields(
  dest: LoadingDestination | null,
  ctx: { originName?: string; billWarehouseName?: string; shippingMode?: string },
): {
  blOrContainerNo: string;
  transportDetails: string;
  route: string;
  containerNo?: string;
  blNo?: string;
  warehouseName?: string;
  destination?: LoadingDestination;
} {
  const origin = ctx.originName || "Local";
  if (!dest) {
    return {
      blOrContainerNo: "—",
      transportDetails: ctx.shippingMode || "Road Transport",
      route: `${origin} → ${ctx.billWarehouseName || "Warehouse"}`,
    };
  }
  const sea = dest.kind === "export" && dest.export?.mode === "sea" ? dest.export.fields : undefined;
  return {
    blOrContainerNo: (dest.kind === "export" ? exportRegisterRef(dest) : "") || "—",
    transportDetails: transportSummary(dest),
    route: `${origin} → ${destinationPlace(dest) || ctx.billWarehouseName || "Warehouse"}`,
    ...(sea?.containerNo ? { containerNo: sea.containerNo } : {}),
    ...(sea?.blNo ? { blNo: sea.blNo } : {}),
    ...(dest.kind === "warehouse" && dest.warehouse?.name ? { warehouseName: dest.warehouse.name } : {}),
    destination: dest,
  };
}
