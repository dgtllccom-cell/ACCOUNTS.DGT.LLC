/**
 * Purchase Booking — 3-step entry model (Booking → Goods → Shipping & Payment).
 *
 * Pure, framework-free rules shared by the wizard (features/purchases/components/purchase-order-wizard.jsx),
 * its side cards (purchase-booking-step-panels.tsx) and tests. Nothing here posts, pays or moves stock:
 * posting/loading eligibility stays in lib/services/purchase-calculation-service.ts and is driven by the
 * stored payment value ("Advance Payment" / "Credit" / "Endorsement" / …), which this file never renames.
 */

export const SHIP_TYPES = ["By Sea", "By Road", "By Train", "By Air"] as const;
export type ShipType = (typeof SHIP_TYPES)[number];

/** Standard container sizes; configured / previously saved sizes are appended by the caller. */
export const DEFAULT_CONTAINER_SIZES = [
  "20 FT Dry", "20 FT HC", "20 FT Reefer", "40 FT Dry", "40 FT HC", "40 FT Reefer",
] as const;
/** Sizes the ERP already offered before this redesign — kept so saved bookings still show their value. */
export const LEGACY_CONTAINER_SIZES = ["Open Top", "Flat Rack", "LCL / Bulk"] as const;

/**
 * Stored payment values. The VALUE is what the posting, payment-routing and loading rules read
 * (resolvePaymentCondition: includes("endorsement") / ("advance") / ("credit") …) — keep them verbatim.
 */
export const PAYMENT_CONDITIONS = [
  { value: "Advance Payment", kind: "advance" },
  { value: "Credit", kind: "credit" },
  { value: "Endorsement", kind: "endorse" },
  { value: "Cash", kind: "due" },
  { value: "Final Payment", kind: "due" },
  { value: "Invoice", kind: "due" },
] as const;
export type PaymentConditionKind = "advance" | "credit" | "endorse" | "due" | "none";

export function paymentConditionKind(value: unknown): PaymentConditionKind {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "none";
  if (raw.includes("endorse")) return "endorse";
  if (raw.includes("advance")) return "advance";
  if (raw.includes("credit")) return "credit";
  return "due";
}

/** Fields each Ship Type asks for in Step 1 (and shows on the Loading & Receiving card). */
export function transportFieldsFor(shipType: unknown): Array<"containerSize" | "containerName" | "containerCount" | "truckName" | "truckCount" | "trainName" | "cargoPlaneName"> {
  switch (normalizeShipType(shipType)) {
    case "By Road": return ["truckName", "truckCount"];
    case "By Train": return ["trainName"];
    case "By Air": return ["cargoPlaneName"];
    default: return ["containerSize", "containerName", "containerCount"];
  }
}

export function normalizeShipType(value: unknown): ShipType {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw.includes("road") || raw.includes("truck")) return "By Road";
  if (raw.includes("train") || raw.includes("rail")) return "By Train";
  if (raw.includes("air")) return "By Air";
  return "By Sea";
}

/**
 * The way the goods travel. `shippingMode` keeps its four stored values (posting, loading and ports read them); the fuller way,
 * such as by road to the port and then by sea, is kept beside it in `shipRoute` / `shipModes`.
 */
export type ShipRoute = { name: string; modes: ShipType[]; transit: boolean; /** word in the central dictionary (pbk.*) */ key?: string };
export const SHIP_ROUTES: readonly ShipRoute[] = [
  { name: "By Sea", modes: ["By Sea"], transit: false, key: "ship_sea_direct" },
  { name: "By Sea with Transit", modes: ["By Sea"], transit: true, key: "ship_sea_transit" },
  { name: "By Road", modes: ["By Road"], transit: false, key: "ship_road" },
  { name: "By Road with Transit", modes: ["By Road"], transit: true, key: "ship_road_transit" },
  { name: "By Road and By Sea", modes: ["By Sea", "By Road"], transit: false, key: "ship_road_sea" },
  { name: "By Train", modes: ["By Train"], transit: false, key: "ship_train" },
  { name: "By Air", modes: ["By Air"], transit: false, key: "ship_air" },
];
export const sameRoute = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
/** the stored mode of a way that uses several: the sea leg carries the B/L, then air, train and road */
export const mainMode = (modes: readonly ShipType[]): ShipType => (["By Sea", "By Air", "By Train", "By Road"] as const).find((m) => modes.includes(m)) ?? "By Sea";

/** Every mode the booking uses. Bills saved before ship routes have the one mode they were saved with. */
export function shipModesOf(form: Record<string, unknown>): ShipType[] {
  const main = normalizeShipType(form.shippingMode);
  const saved = (Array.isArray(form.shipModes) ? form.shipModes : []).filter((m): m is ShipType => (SHIP_TYPES as readonly unknown[]).includes(m));
  return saved.includes(main) ? SHIP_TYPES.filter((m) => saved.includes(m)) : [main];
}
export function routeOf(form: Record<string, unknown>): ShipRoute {
  const modes = shipModesOf(form), transit = form.hasTransit === "yes";
  const name = String(form.shipRoute ?? "").trim();
  // the mode was changed elsewhere after the route was chosen: the mode wins
  const named = SHIP_ROUTES.find((r) => sameRoute(r.name, name));
  if (name && !(named && mainMode(named.modes) !== normalizeShipType(form.shippingMode))) {
    if (!named || named.modes.length > 1) return { name: named?.name ?? name, modes, transit };
  }
  return SHIP_ROUTES.find((r) => r.modes.length === 1 && r.modes[0] === normalizeShipType(form.shippingMode) && r.transit === transit) ?? SHIP_ROUTES.find((r) => r.modes.length === 1 && r.modes[0] === normalizeShipType(form.shippingMode))!;
}
/** What choosing a way writes on the booking form. */
export const routePatch = (r: ShipRoute) => ({ shippingMode: mainMode(r.modes), shipRoute: r.name, shipModes: [...r.modes], hasTransit: r.transit ? "yes" : "no",
  // a new way starts every part with its own mode again
  loadingMode: "", transitMode: "", receivingMode: "" });

/** How one part of the way is travelled: the mode asked for that part, else the booking's own ship type (bills saved before this question). */
export type RouteLegKey = "loading" | "transit" | "receiving";
export function legMode(form: Record<string, unknown> | null | undefined, leg: RouteLegKey): ShipType {
  const saved = form?.[`${leg}Mode`];
  return (SHIP_TYPES as readonly unknown[]).includes(saved) ? saved as ShipType : normalizeShipType(form?.shippingMode);
}

/** Transport quantity for the current ship type (containers or trucks); null when the mode has none. */
export function transportQuantity(form: Record<string, unknown>): { kind: "container" | "truck"; qty: number } | null {
  const mode = normalizeShipType(form.shippingMode);
  if (mode === "By Sea") return { kind: "container", qty: num(form.containerCount) };
  if (mode === "By Road") return { kind: "truck", qty: num(form.truckCount) };
  return null;
}

/**
 * Price basis. P/KGs and P/LBs keep the ERP's original formula ((net ÷ divide value) × rate) so every
 * saved booking re-calculates to the same amount. P/MT prices per metric tonne; P/Qty per quantity unit
 * (Bag, Carton, …).
 */
export const PRICE_TYPES = ["P/KGs", "P/MT", "P/Qty", "P/LBs"] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

export type GoodsLineInput = {
  qtyNo?: unknown; qtyKgs?: unknown; emptyKgs?: unknown; divideWeight?: unknown;
  coursePrice?: unknown; priceType?: unknown;
};

export type GoodsLineCalc = {
  grossWeight: number; emptyWeight: number; netWeight: number; mt: number; totalAmount: number;
};

const round = (n: number, places = 4) => {
  const f = 10 ** places;
  return Math.round((n + Number.EPSILON) * f) / f;
};
function num(v: unknown): number {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function calculateGoodsLine(line: GoodsLineInput): GoodsLineCalc {
  const qtyNo = num(line.qtyNo);
  const grossWeight = round(qtyNo * num(line.qtyKgs));
  const emptyWeight = round(qtyNo * num(line.emptyKgs));
  const netWeight = round(Math.max(0, grossWeight - emptyWeight));
  const mt = round(netWeight / 1000, 6);
  const rate = num(line.coursePrice);
  const divide = num(line.divideWeight) > 0 ? num(line.divideWeight) : 1;
  const priceType = String(line.priceType || "P/KGs");
  let totalAmount: number;
  if (priceType === "P/MT") totalAmount = mt * rate;
  else if (priceType === "P/Qty") totalAmount = qtyNo * rate;
  else totalAmount = (netWeight / divide) * rate;
  return { grossWeight, emptyWeight, netWeight, mt, totalAmount: round(totalAmount, 2) };
}

/** Purchase currency → final currency with the booking's Multiply / Divide method. */
export function convertAmount(amount: number, exchangeRate: unknown, operator: unknown): number {
  const rate = num(exchangeRate);
  if (!(rate > 0)) return 0;
  return round(operator === "/" ? amount / rate : amount * rate, 2);
}

export type PricedGoodsLine = Record<string, unknown> & {
  qtyNo: number; grossWeight: number; emptyWeight: number; netWeight: number; mt: number;
  totalAmount: number; finalAmount: number; exchangeRate: number; op: "*" | "/"; perUnitAmount: number;
};

/**
 * Re-price a saved goods line with the booking's CURRENT exchange rate / method (Step 1 owns them).
 * The purchase-currency amount is the line's own; only the converted figures follow the booking FX —
 * the same rule the server applies on save (lib/purchases/booking-edit-totals.ts).
 */
export function priceGoodsLine(line: Record<string, unknown>, fx: { exchangeRate: unknown; operator: unknown }): PricedGoodsLine {
  const qtyNo = num(line.qtyNo);
  const calc = calculateGoodsLine(line);
  const hasSavedGross = line.grossWeight !== undefined && line.grossWeight !== null && line.grossWeight !== "";
  const grossWeight = hasSavedGross ? num(line.grossWeight) : calc.grossWeight;
  const netWeight = line.netWeight !== undefined && line.netWeight !== null && line.netWeight !== "" ? num(line.netWeight) : calc.netWeight;
  const emptyWeight = round(Math.max(0, grossWeight - netWeight));
  const totalAmount = line.totalAmount !== undefined && line.totalAmount !== null && line.totalAmount !== ""
    ? round(num(line.totalAmount), 2) : calc.totalAmount;
  const op = fx.operator === "/" ? "/" : "*";
  const finalAmount = convertAmount(totalAmount, fx.exchangeRate, op);
  return {
    ...line, qtyNo, grossWeight, emptyWeight, netWeight, mt: round(netWeight / 1000, 6),
    totalAmount, finalAmount, exchangeRate: num(fx.exchangeRate), op,
    perUnitAmount: qtyNo > 0 ? round(finalAmount / qtyNo, 2) : 0,
  };
}

export type BookingTotals = {
  totalQty: number; totalGross: number; totalEmpty: number; totalNet: number; totalMt: number;
  totalPurchase: number; totalFinal: number;
};

export function bookingTotals(lines: PricedGoodsLine[]): BookingTotals {
  const sum = (pick: (l: PricedGoodsLine) => number, places = 4) => round(lines.reduce((t, l) => t + pick(l), 0), places);
  return {
    totalQty: sum((l) => l.qtyNo),
    totalGross: sum((l) => l.grossWeight),
    totalEmpty: sum((l) => l.emptyWeight),
    totalNet: sum((l) => l.netWeight),
    totalMt: sum((l) => l.mt, 6),
    totalPurchase: sum((l) => l.totalAmount, 2),
    totalFinal: sum((l) => l.finalAmount, 2),
  };
}

/** Advance split in both currencies. Percent is clamped to 0–100. */
export function advanceSplit(totals: { totalPurchase: number; totalFinal: number }, percent: unknown) {
  const pct = Math.min(100, Math.max(0, num(percent)));
  const advancePurchase = round(totals.totalPurchase * pct / 100, 2);
  const advanceFinal = round(totals.totalFinal * pct / 100, 2);
  return {
    percent: pct,
    advancePurchase, advanceFinal,
    remainingPurchase: round(totals.totalPurchase - advancePurchase, 2),
    remainingFinal: round(totals.totalFinal - advanceFinal, 2),
  };
}

/** Distinct non-empty strings, first spelling wins, sorted for display. */
export function distinctOptions(...lists: Array<ReadonlyArray<unknown> | null | undefined>): string[] {
  const seen = new Map<string, string>();
  for (const list of lists) {
    for (const v of list ?? []) {
      const s = String(v ?? "").trim();
      if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
    }
  }
  return [...seen.values()];
}
