/**
 * What carries ONE loading, by how it goes (owner 1-Jan-2027): by sea the vessel's name, by air the aircraft's, by train the
 * train's, by road the truck's. Each name has its own key, so a loading never shows a truck under "vessel" of a ship.
 */
export type CarrierKey = "vessel" | "aircraft" | "train" | "truck";

export function carrierKeyOf(mode: unknown): CarrierKey {
  const m = String(mode ?? "").toLowerCase();
  if (/air|flight/.test(m)) return "aircraft";
  if (/rail|train/.test(m)) return "train";
  if (/road|truck|land/.test(m)) return "truck";
  return "vessel";
}

/** [dictionary key, English] of the name field and of the same word on lists and papers. */
export const CARRIER_LABEL: Record<CarrierKey, [string, string]> = {
  vessel: ["sld.vessel", "Vessel name"],
  aircraft: ["ldc.aircraft_name", "Aircraft name"],
  train: ["ldc.train_name", "Train name"],
  truck: ["pbk.truck_name", "Truck Name"],
};

const s = (v: unknown) => String(v ?? "").trim();

/** The name to show for a saved loading. `old` is what the screen showed before these names existed (an old entry keeps it). */
export function carrierNameOf(mode: unknown, d: Record<string, unknown> | null | undefined, old = ""): string {
  const key = carrierKeyOf(mode), p = d ?? {};
  const own = key === "vessel" ? s(p.vesselName) || s(p.vessel) : key === "aircraft" ? [s(p.aircraftName), s(p.flight)].filter(Boolean).join(" / ") : key === "train" ? s(p.trainName) : [s(p.truckName), s(p.vehicle)].filter(Boolean).join(" / ");
  return own || s(old);
}
