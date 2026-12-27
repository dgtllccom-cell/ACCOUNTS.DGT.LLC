/** Cross-stuffing on a customer order: goods go straight from one vehicle or container into another, without a warehouse. */
export type StuffingVehicle = { /** "container", or a truck type of the Truck Master list */ kind: string; truckName: string; truckNumber: string; containerNumber: string; blNumber: string; driverName: string; driverMobile: string };
export type CrossStuffing = { place: string; date: string; from: StuffingVehicle; to: StuffingVehicle };
export type StuffingField = "place" | `${"from" | "to"}.${keyof StuffingVehicle}`;

export const blankVehicle = (v: Partial<StuffingVehicle> = {}): StuffingVehicle => ({ kind: "", truckName: "", truckNumber: "", containerNumber: "", blNumber: "", driverName: "", driverMobile: "", ...v });

/** A container needs its container no. and BL no.; any truck needs the truck's name. Truck no. and driver always. */
export function stuffingMissing(c: CrossStuffing): StuffingField[] {
  const out: StuffingField[] = c.place.trim() ? [] : ["place"];
  for (const side of ["from", "to"] as const) {
    const v = c[side];
    const must: Array<keyof StuffingVehicle> = ["kind", "truckNumber", "driverName", ...(v.kind === "container" ? (["containerNumber", "blNumber"] as const) : v.kind ? (["truckName"] as const) : [])];
    for (const f of must) if (!String(v[f]).trim()) out.push(`${side}.${f}`);
  }
  return out;
}

export const vehicleLabel = (v: StuffingVehicle): string => [v.kind === "container" ? v.containerNumber : v.truckName, v.truckNumber].filter(Boolean).join(" / ");
export const stuffingLabel = (c: CrossStuffing): string => `${vehicleLabel(c.from)} → ${vehicleLabel(c.to)}`;
