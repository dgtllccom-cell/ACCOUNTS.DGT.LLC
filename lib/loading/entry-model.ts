/**
 * Loading-entry model — the ONE pure model behind the shared "New Loading Entry" side panel
 * (components/erp/loading-entry-panel.tsx) used by Local Purchase Loading, Purchase Booking Loading
 * and Sales Local Loading. No React, no I/O, no database: every function here is a plain function so the
 * three modules and their API routes share exactly the same rules.
 *
 * RULES THIS MODEL ENCODES
 *  - ONE ENTRY = ONE QUANTITY, counted once toward "loaded". The destination (warehouse / shift to another
 *    truck / export) is an ATTRIBUTE of that entry (`destination`), never a second quantity row.
 *  - Truck "on board" = loaded onto it − shifted from it + shifted onto it. A truck that shifted goods away
 *    and is back at 0 is EMPTY (red card). Truck numbers are compared through normalizeTruckNo().
 *  - Payment is NOT part of this model. Loading eligibility/payment gates stay in each module's API.
 *  - Stock status is DISPLAY ONLY (stockStatusOf). Nothing here writes stock, lots or movements.
 *
 * STORED SHAPE (extra keys on the entry object the module already stores in its own jsonb — no schema change):
 *   truckName?: string, truckId?: string, driverMobile?: string,
 *   destination: { kind, warehouse?: {id?,name,mobile,other?}, shift?: {toTruckNo,toTruckName?,toDriverMobile,date?},
 *                  export?: {mode, fields:{...}} }
 * Keys deliberately avoid the money words matched by lib/purchases/loading-redaction.ts (price|amount|rate|total|
 * charge|account …) so a login without financial access still receives the whole operational payload — that is
 * why "port of discharge" is stored as `portOfUnloading` (a key containing "charge" would be stripped).
 */

// ───────────────────────────── types ─────────────────────────────

export type LoadingDestinationKind = "warehouse" | "shift" | "export";
export type ExportMode = "sea" | "road" | "train" | "air";

export const LOADING_DESTINATION_KINDS: readonly LoadingDestinationKind[] = ["warehouse", "shift", "export"];
export const EXPORT_MODES: readonly ExportMode[] = ["sea", "road", "train", "air"];

/** The shape stored on a loading entry (`entry.destination`). */
export type LoadingDestination = {
  kind: LoadingDestinationKind;
  warehouse?: { id?: string; name: string; mobile: string; other?: boolean };
  shift?: { toTruckNo: string; toTruckName?: string; toDriverMobile: string; date?: string };
  export?: { mode: ExportMode; fields: Record<string, string> };
};

/** Every value of the panel form (all text inputs are strings, exactly as typed). */
export type LoadingEntryValues = {
  truckId?: string;
  truckNo: string;
  truckName: string;
  driverName: string;
  driverMobile: string;
  loadingDate: string; // yyyy-mm-dd
  quantity: string;
  grossWeight: string;
  netWeight: string;
  /** Goods line key when the bill has several goods lines (panel prop `goodsOptions`). */
  goodsKey?: string;
  destinationKind: LoadingDestinationKind;
  warehouseId: string;
  warehouseName: string;
  warehouseMobile: string;
  /** true when "Other" was chosen and `warehouseName` is free text. */
  warehouseOther: boolean;
  shiftToTruckNo: string;
  shiftToTruckName: string;
  shiftToDriverMobile: string;
  shiftDate: string;
  exportMode: ExportMode;
  /** keyed by EXPORT_MODE_FIELDS[exportMode][n].key */
  exportFields: Record<string, string>;
  remarks: string;
};

/** An already-saved entry of THIS bill, normalised by the module for the panel's right column. */
export type PanelEntry = {
  id: string;
  truckNo: string;
  /** Truck Master id when the truck was picked from the master; absent = free-text / temporary truck (older entries too). */
  truckId?: string;
  truckName?: string;
  driverName?: string;
  loadingDate: string;
  quantity: number;
  unit?: string;
  gross?: number;
  net?: number;
  destination?: LoadingDestination | null;
  status?: string;
  createdAt?: string;
};

export type TruckCard = { truckNo: string; truckName?: string; onBoard: number; empty: boolean; /** true when the truck came from the Truck Master */ registered?: boolean };

/** Registered (picked from the Truck Master) vs temporary (typed in, not yet confirmed). Pure; older entries without a truckId are temporary. */
export function truckKindOf(entry: { truckNo?: unknown; truckId?: unknown }): "registered" | "temporary" | "none" {
  const no = normalizeTruckNo(entry.truckNo);
  if (!no || no === "—" || no === "-") return "none";
  return clean(entry.truckId) ? "registered" : "temporary";
}

export type StockStatus = "loaded" | "in_transit" | "at_port" | "in_warehouse";

/** `errors` maps a field key to an i18n KEY (lent.err_*); `ok` is true when there are none. */
export type ValidationResult = { ok: boolean; errors: Record<string, string> };

export type ExportFieldKind = "text" | "mobile" | "country" | "port";
export type ExportFieldSpec = { key: string; labelKey: string; required: boolean; kind?: ExportFieldKind };

/**
 * The fields of every export mode. `labelKey` is a full lent.* dictionary key. kind "port" covers ports, stations
 * and airports (a location text), "country" a destination country, "mobile" a phone number.
 */
export const EXPORT_MODE_FIELDS: Record<ExportMode, ExportFieldSpec[]> = {
  sea: [
    { key: "containerNo", labelKey: "lent.exp_container_no", required: true },
    { key: "sealNo", labelKey: "lent.exp_seal_no", required: false },
    { key: "vesselVoyage", labelKey: "lent.exp_vessel_voyage", required: false },
    { key: "blNo", labelKey: "lent.exp_bl_no", required: true },
    { key: "portOfLoading", labelKey: "lent.exp_port_loading", required: false, kind: "port" },
    { key: "portOfUnloading", labelKey: "lent.exp_port_unloading", required: true, kind: "port" },
  ],
  road: [
    { key: "exportTruckNo", labelKey: "lent.exp_truck_no", required: true },
    { key: "driverMobile", labelKey: "lent.exp_driver_mobile", required: true, kind: "mobile" },
    { key: "gatePassNo", labelKey: "lent.exp_gate_pass", required: false },
    { key: "destinationCountry", labelKey: "lent.exp_dest_country", required: true, kind: "country" },
  ],
  train: [
    { key: "wagonNo", labelKey: "lent.exp_wagon_no", required: true },
    { key: "trainNo", labelKey: "lent.exp_train_no", required: false },
    { key: "fromStation", labelKey: "lent.exp_from_station", required: true, kind: "port" },
    { key: "toStation", labelKey: "lent.exp_to_station", required: true, kind: "port" },
  ],
  air: [
    { key: "awbNo", labelKey: "lent.exp_awb_no", required: true },
    { key: "flightNo", labelKey: "lent.exp_flight_no", required: false },
    { key: "fromAirport", labelKey: "lent.exp_from_airport", required: true, kind: "port" },
    { key: "toAirport", labelKey: "lent.exp_to_airport", required: true, kind: "port" },
  ],
};

export const LENT_ERR = {
  required: "lent.err_required",
  quantityRange: "lent.err_quantity_range",
  mobile: "lent.err_mobile",
  sameTruck: "lent.err_same_truck",
  date: "lent.err_date",
  number: "lent.err_number",
} as const;

// ───────────────────────────── small helpers ─────────────────────────────

const MAX_TEXT = 200;
const EPS = 1e-9;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clean = (v: unknown): string => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_TEXT);
const round = (n: number, dp: number): number => {
  const f = 10 ** dp;
  return Math.round((n + Number.EPSILON) * f) / f;
};
const compact = <T extends Record<string, unknown>>(o: T): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "") out[k] = v;
  return out as T;
};

/** Trim, collapse inner spaces, upper-case — the key under which a truck is compared. */
export function normalizeTruckNo(s: unknown): string {
  return clean(s).toUpperCase();
}

/** "1,000.5" / "1000.5" / 1000.5 -> number; blank or junk -> NaN. */
export function parseNumber(v: unknown): number {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/,/g, "").trim();
  return s ? Number(s) : NaN;
}

export function isIsoDate(v: unknown): boolean {
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Loose phone check: optional +, 6–15 digits, spaces / dashes / dots / brackets ignored. A number of zeros only ("0", "0000")
 * means "not known" (owner 31-Dec-2026: a hired Dubai truck whose driver gave no number); it is accepted and printed as it
 * was written, so a loading is not stopped for a number nobody has.
 */
export function isLooseMobile(v: unknown): boolean {
  const s = String(v ?? "").replace(/[\s().-]/g, "");
  return /^0+$/.test(s) || /^\+?\d{6,15}$/.test(s);
}

/** booked − loaded, never negative, 4 dp (same precision as the Local Purchase remaining rule). */
export function remainingOf(booked: number, loaded: number): number {
  const b = Number.isFinite(booked) ? booked : 0;
  const l = Number.isFinite(loaded) ? loaded : 0;
  return Math.max(0, round(b - l, 4));
}

/** Pre-fill: this quantity's share of the bill's total weight, 2 dp; 0 when it cannot be computed. */
export function proportionalWeight(qty: number, booked: number, totalWeight: number): number {
  if (!(booked > 0) || !(qty > 0) || !(totalWeight > 0)) return 0;
  return round((qty / booked) * totalWeight, 2);
}

/**
 * The first phone number of a warehouse master `contact_number` (a JSON string `[{type,value}]`, a plain
 * string, or an already-parsed array). Best effort — "" when nothing usable is found.
 */
export function primaryContactOf(raw: unknown): string {
  let v: unknown = raw;
  if (typeof v === "string") {
    const s = v.trim();
    if (!s) return "";
    if (!/^[[{]/.test(s)) return s.slice(0, MAX_TEXT);
    try { v = JSON.parse(s); } catch { return ""; }
  }
  const first = Array.isArray(v) ? v[0] : v;
  if (typeof first === "string" || typeof first === "number") return clean(first);
  if (isRecord(first)) return clean(first.value ?? first.number ?? first.phone ?? first.mobile);
  return "";
}

// ───────────────────────────── form values ─────────────────────────────

export function blankEntryValues(todayIso: string, overrides: Partial<LoadingEntryValues> = {}): LoadingEntryValues {
  return {
    truckNo: "",
    truckName: "",
    driverName: "",
    driverMobile: "",
    loadingDate: todayIso,
    quantity: "",
    grossWeight: "",
    netWeight: "",
    destinationKind: "warehouse",
    warehouseId: "",
    warehouseName: "",
    warehouseMobile: "",
    warehouseOther: false,
    shiftToTruckNo: "",
    shiftToTruckName: "",
    shiftToDriverMobile: "",
    shiftDate: todayIso,
    exportMode: "sea",
    exportFields: {},
    remarks: "",
    ...overrides,
  };
}

/** Trimmed copy of the form values (truck numbers normalised) — what the panel hands to `onSubmit`. */
export function normalizeEntryValues(v: LoadingEntryValues): LoadingEntryValues {
  const exportFields: Record<string, string> = {};
  for (const [k, val] of Object.entries(v.exportFields ?? {})) exportFields[k] = clean(val);
  return {
    ...v,
    truckNo: normalizeTruckNo(v.truckNo),
    truckName: clean(v.truckName),
    driverName: clean(v.driverName),
    driverMobile: clean(v.driverMobile),
    loadingDate: clean(v.loadingDate),
    quantity: clean(v.quantity),
    grossWeight: clean(v.grossWeight),
    netWeight: clean(v.netWeight),
    warehouseName: clean(v.warehouseName),
    warehouseMobile: clean(v.warehouseMobile),
    shiftToTruckNo: normalizeTruckNo(v.shiftToTruckNo),
    shiftToTruckName: clean(v.shiftToTruckName),
    shiftToDriverMobile: clean(v.shiftToDriverMobile),
    shiftDate: clean(v.shiftDate),
    exportFields,
    remarks: String(v.remarks ?? "").trim(),
  };
}

// ───────────────────────────── destination ─────────────────────────────

/** Form values -> the stored destination (only the chosen kind, only the chosen export mode's known fields). */
export function buildDestination(v: LoadingEntryValues): LoadingDestination {
  if (v.destinationKind === "shift") {
    return {
      kind: "shift",
      shift: compact({
        toTruckNo: normalizeTruckNo(v.shiftToTruckNo),
        toTruckName: clean(v.shiftToTruckName),
        toDriverMobile: clean(v.shiftToDriverMobile),
        date: clean(v.shiftDate) || clean(v.loadingDate),
      }) as NonNullable<LoadingDestination["shift"]>,
    };
  }
  if (v.destinationKind === "export") {
    const mode = EXPORT_MODES.includes(v.exportMode) ? v.exportMode : "sea";
    const fields: Record<string, string> = {};
    for (const spec of EXPORT_MODE_FIELDS[mode]) {
      const val = clean(v.exportFields?.[spec.key]);
      if (val) fields[spec.key] = val;
    }
    return { kind: "export", export: { mode, fields } };
  }
  return {
    kind: "warehouse",
    warehouse: compact({
      id: v.warehouseOther ? "" : clean(v.warehouseId),
      name: clean(v.warehouseName),
      mobile: clean(v.warehouseMobile),
      other: v.warehouseOther ? true : undefined,
    }) as NonNullable<LoadingDestination["warehouse"]>,
  };
}

/** Inverse of buildDestination: the panel values that re-create a saved destination (Edit of an entry). */
export function valuesFromDestination(dest: LoadingDestination | null | undefined): Partial<LoadingEntryValues> {
  if (!dest) return {};
  if (dest.kind === "shift") {
    return {
      destinationKind: "shift",
      shiftToTruckNo: dest.shift?.toTruckNo ?? "",
      shiftToTruckName: dest.shift?.toTruckName ?? "",
      shiftToDriverMobile: dest.shift?.toDriverMobile ?? "",
      shiftDate: dest.shift?.date ?? "",
    };
  }
  if (dest.kind === "export") {
    return { destinationKind: "export", exportMode: dest.export?.mode ?? "sea", exportFields: { ...(dest.export?.fields ?? {}) } };
  }
  return {
    destinationKind: "warehouse",
    warehouseId: dest.warehouse?.other ? "" : (dest.warehouse?.id ?? ""),
    warehouseName: dest.warehouse?.name ?? "",
    warehouseMobile: dest.warehouse?.mobile ?? "",
    warehouseOther: Boolean(dest.warehouse?.other),
  };
}

/**
 * Tolerant reader for whatever a record holds: an object, a JSON string (even double-encoded), or junk.
 * Unknown keys are DROPPED (export fields are whitelisted per mode), so it doubles as the server-side sanitiser:
 * `const dest = parseDestination(body.destination)` -> validateDestination(dest, {truckNo}) -> store `dest`.
 */
export function parseDestination(raw: unknown): LoadingDestination | null {
  let v: unknown = raw;
  for (let i = 0; i < 2 && typeof v === "string"; i++) {
    try { v = JSON.parse(v); } catch { return null; }
  }
  if (!isRecord(v)) return null;
  const kind = clean(v.kind).toLowerCase() as LoadingDestinationKind;
  if (!LOADING_DESTINATION_KINDS.includes(kind)) return null;

  if (kind === "warehouse") {
    const w = isRecord(v.warehouse) ? v.warehouse : null;
    if (!w) return { kind };
    return {
      kind,
      warehouse: compact({
        id: clean(w.id),
        name: clean(w.name),
        mobile: clean(w.mobile),
        other: w.other === true || w.other === "true" ? true : undefined,
      }) as NonNullable<LoadingDestination["warehouse"]>,
    };
  }
  if (kind === "shift") {
    const s = isRecord(v.shift) ? v.shift : null;
    if (!s) return { kind };
    return {
      kind,
      shift: compact({
        toTruckNo: normalizeTruckNo(s.toTruckNo),
        toTruckName: clean(s.toTruckName),
        toDriverMobile: clean(s.toDriverMobile),
        date: clean(s.date),
      }) as NonNullable<LoadingDestination["shift"]>,
    };
  }
  const e = isRecord(v.export) ? v.export : null;
  const mode = clean(e?.mode).toLowerCase() as ExportMode;
  if (!e || !EXPORT_MODES.includes(mode)) return { kind };
  const src = isRecord(e.fields) ? e.fields : {};
  const fields: Record<string, string> = {};
  for (const spec of EXPORT_MODE_FIELDS[mode]) {
    const val = clean(src[spec.key]);
    if (val) fields[spec.key] = val;
  }
  return { kind, export: { mode, fields } };
}

function isFormValues(x: unknown): x is LoadingEntryValues {
  return isRecord(x) && "destinationKind" in x;
}

/**
 * Required-field rules of the chosen destination. Accepts the STORED destination (server) or the form values
 * (client) — the same rules either way. `ctx.truckNo` is the truck being loaded (a shift must go to ANOTHER truck).
 * Error keys: warehouse.name, warehouse.mobile, shift.toTruckNo, shift.toDriverMobile, shift.date, export.mode,
 * export.<fieldKey>, destination.kind.
 */
export function validateDestination(
  input: LoadingDestination | LoadingEntryValues | null | undefined,
  ctx: { truckNo?: string; exportOptional?: boolean; warehouseMobileOptional?: boolean } = {},
): ValidationResult {
  const errors: Record<string, string> = {};
  const dest: LoadingDestination | null = isFormValues(input) ? buildDestination(input) : (input ?? null);
  const truckNo = normalizeTruckNo(ctx.truckNo ?? (isFormValues(input) ? input.truckNo : ""));

  if (!dest || !LOADING_DESTINATION_KINDS.includes(dest.kind)) {
    errors["destination.kind"] = LENT_ERR.required;
  } else if (dest.kind === "warehouse") {
    if (!clean(dest.warehouse?.name)) errors["warehouse.name"] = LENT_ERR.required;
    const mobile = clean(dest.warehouse?.mobile);
    // Purchase loading: only the warehouse (its account) is asked — the mobile comes from the warehouse record if any.
    if (!mobile) { if (!ctx.warehouseMobileOptional) errors["warehouse.mobile"] = LENT_ERR.required; }
    else if (!isLooseMobile(mobile)) errors["warehouse.mobile"] = LENT_ERR.mobile;
  } else if (dest.kind === "shift") {
    const to = normalizeTruckNo(dest.shift?.toTruckNo);
    if (!to) errors["shift.toTruckNo"] = LENT_ERR.required;
    else if (truckNo && to === truckNo) errors["shift.toTruckNo"] = LENT_ERR.sameTruck;
    const mobile = clean(dest.shift?.toDriverMobile);
    if (!mobile) errors["shift.toDriverMobile"] = LENT_ERR.required;
    else if (!isLooseMobile(mobile)) errors["shift.toDriverMobile"] = LENT_ERR.mobile;
    const date = clean(dest.shift?.date);
    if (date && !isIsoDate(date)) errors["shift.date"] = LENT_ERR.date;
  } else {
    const mode = dest.export?.mode;
    if (!mode || !EXPORT_MODES.includes(mode)) {
      errors["export.mode"] = LENT_ERR.required;
    } else {
      for (const spec of EXPORT_MODE_FIELDS[mode]) {
        const val = clean(dest.export?.fields?.[spec.key]);
        // Purchase loading (exportOptional): the export details are entered here only if known — the Sale completes them.
        if (!val) { if (spec.required && !ctx.exportOptional) errors[`export.${spec.key}`] = LENT_ERR.required; }
        else if (spec.kind === "mobile" && !isLooseMobile(val)) errors[`export.${spec.key}`] = LENT_ERR.mobile;
      }
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/** Whole-form validation (client). `remaining` is the most this entry may carry (booked − already loaded). */
export function validateLoadingEntry(
  values: LoadingEntryValues,
  opts: { remaining: number; exportOptional?: boolean; truckOptional?: boolean; warehouseMobileOptional?: boolean },
): ValidationResult {
  const errors: Record<string, string> = {};
  // Purchase loading: a truck is the user's choice (goods can go straight to a warehouse / export list without one).
  if (!normalizeTruckNo(values.truckNo) && !opts.truckOptional) errors.truckNo = LENT_ERR.required;
  if (!clean(values.loadingDate)) errors.loadingDate = LENT_ERR.required;
  else if (!isIsoDate(values.loadingDate)) errors.loadingDate = LENT_ERR.date;

  const qty = parseNumber(values.quantity);
  if (!clean(values.quantity)) errors.quantity = LENT_ERR.required;
  else if (!Number.isFinite(qty) || qty <= 0 || qty > opts.remaining + EPS) errors.quantity = LENT_ERR.quantityRange;

  for (const key of ["grossWeight", "netWeight"] as const) {
    if (!clean(values[key])) continue;
    const n = parseNumber(values[key]);
    if (!Number.isFinite(n) || n < 0) errors[key] = LENT_ERR.number;
  }
  if (clean(values.driverMobile) && !isLooseMobile(values.driverMobile)) errors.driverMobile = LENT_ERR.mobile;

  Object.assign(errors, validateDestination(values, { exportOptional: opts.exportOptional, warehouseMobileOptional: opts.warehouseMobileOptional }).errors);
  return { ok: Object.keys(errors).length === 0, errors };
}

/**
 * The extra keys every module stores on the entry object it already persists (no new table/column):
 * { truckId?, truckName?, driverMobile?, destination }.
 */
export function storedEntryFields(values: LoadingEntryValues): {
  truckId?: string; truckName?: string; driverMobile?: string; destination: LoadingDestination;
} {
  const v = normalizeEntryValues(values);
  return {
    ...compact({ truckId: clean(v.truckId), truckName: v.truckName, driverMobile: v.driverMobile }),
    destination: buildDestination(v),
  };
}

/** A short neutral reference for a destination (warehouse name / new truck / BL, wagon, AWB or truck of an export). */
export function destinationReference(dest: LoadingDestination | null | undefined): string {
  if (!dest) return "";
  if (dest.kind === "warehouse") return clean(dest.warehouse?.name);
  if (dest.kind === "shift") return normalizeTruckNo(dest.shift?.toTruckNo);
  const f = dest.export?.fields ?? {};
  switch (dest.export?.mode) {
    case "sea": return clean(f.blNo || f.containerNo);
    case "road": return clean(f.exportTruckNo);
    case "train": return clean(f.wagonNo || f.trainNo);
    case "air": return clean(f.awbNo || f.flightNo);
    default: return "";
  }
}

// ───────────────────────────── entries / trucks ─────────────────────────────

/** Newest first: loading date, then the time it was recorded, then the order it was stored in. Pure, stable. */
export function sortNewestFirst<T extends { loadingDate?: string; createdAt?: string }>(entries: readonly T[]): T[] {
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) =>
      String(b.e.loadingDate ?? "").localeCompare(String(a.e.loadingDate ?? ""))
      || String(b.e.createdAt ?? "").localeCompare(String(a.e.createdAt ?? ""))
      || b.i - a.i)
    .map((x) => x.e);
}

/** The truck a destination moves the goods ONTO: the normalised new truck of a shift, "" for anything else or a "shift" to the same truck. */
export function shiftTargetOf(dest: LoadingDestination | null | undefined, ownTruckNo: unknown): string {
  const to = dest?.kind === "shift" ? normalizeTruckNo(dest.shift?.toTruckNo) : "";
  return to && to !== normalizeTruckNo(ownTruckNo) ? to : "";
}

/**
 * Trucks now. Per truck: on board = loaded onto it − shifted from it + shifted onto it. `empty` = it shifted goods
 * away and now holds none. Newest activity first (stable). A shift entry moves ITS quantity once: the entry's
 * quantity is still counted a single time toward "loaded" by the caller.
 */
export function truckBoard(entries: readonly PanelEntry[]): TruckCard[] {
  type Acc = { truckNo: string; truckName?: string; onBoard: number; shiftedAway: boolean; touched: number; registered?: boolean };
  const trucks = new Map<string, Acc>();
  let step = 0;
  const touch = (no: string, name?: string, truckId?: string): Acc | null => {
    const key = normalizeTruckNo(no);
    if (!key) return null;
    const acc = trucks.get(key) ?? { truckNo: key, onBoard: 0, shiftedAway: false, touched: 0 };
    if (clean(name)) acc.truckName = clean(name);
    if (clean(truckId)) acc.registered = true;
    acc.touched = step++;
    trucks.set(key, acc);
    return acc;
  };

  for (const e of sortNewestFirst(entries).reverse()) {
    const qty = Number(e.quantity);
    if (!(qty > 0)) continue;
    const from = touch(e.truckNo, e.truckName, e.truckId);
    if (!from) continue;
    from.onBoard = round(from.onBoard + qty, 4);
    const toNo = shiftTargetOf(e.destination, from.truckNo);
    if (toNo) {
      from.onBoard = round(from.onBoard - qty, 4);
      from.shiftedAway = true;
      const to = touch(toNo, e.destination?.shift?.toTruckName);
      if (to) to.onBoard = round(to.onBoard + qty, 4);
    }
  }

  return [...trucks.values()]
    .sort((a, b) => b.touched - a.touched)
    .map((a) => compact({ truckNo: a.truckNo, truckName: a.truckName, onBoard: a.onBoard, empty: a.shiftedAway && a.onBoard <= 0, registered: a.registered }) as TruckCard);
}

/**
 * DISPLAY-ONLY mapping of an entry's destination onto the existing Journal Booking Stock statuses.
 * ASSUMPTION — the owner confirms it; nothing here writes stock:
 *   no destination ................ "loaded"
 *   warehouse ..................... "in_warehouse" once received (ctx.received), "in_transit" once departed, else "loaded"
 *   shift to another truck ........ "in_transit"
 *   export by sea / air / train ... "at_port" until it departs (ctx.departed), then "in_transit"
 *   export by road ................ "in_transit"
 */
export function stockStatusOf(
  entry: { destination?: LoadingDestination | null },
  ctx: { received?: boolean; departed?: boolean } = {},
): StockStatus {
  const d = entry.destination;
  if (!d) return "loaded";
  if (d.kind === "warehouse") return ctx.received ? "in_warehouse" : ctx.departed ? "in_transit" : "loaded";
  if (d.kind === "shift") return "in_transit";
  switch (d.export?.mode) {
    case "road": return "in_transit";
    case "sea":
    case "air":
    case "train": return ctx.departed ? "in_transit" : "at_port";
    default: return "loaded";
  }
}
