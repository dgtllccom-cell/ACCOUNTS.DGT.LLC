/**
 * How the goods of a customer order travel, part by part: a truck to the port, every way between two countries, and a truck from the
 * port to the last place. A road part needs a truck; a sea part a container with its seal and BL; the truck beside a sea part carries that container.
 */
type Rec = Record<string, any>;
export type Way = "by_road" | "by_sea" | "by_air" | "by_rail";
export type Carrier = {
  mode?: "permanent" | "hired" | "later";
  truckId?: string; truckNumber?: string; driverName?: string; driverMobile?: string; company?: string; vehicleType?: string;
  containerNo?: string; sealNo?: string; blNo?: string; vessel?: string;
  /** air waybill or railway receipt, and the flight or wagon */
  waybillNo?: string; carriageNo?: string;
};
export type TransportPart = {
  key: string;
  way: Way;
  /** to the port, between two countries, inside a country from one port to another, or from the port to the last place */
  role: "to_port" | "leg" | "between_ports" | "from_port";
  from: string;
  to: string;
  /** position of the way between two countries this part is (ERP route leg) */
  leg?: number;
  /** the sea part whose container this truck carries */
  carries?: string;
  carrier: Carrier;
};

const node = (country: unknown, point: unknown) => [point, country].map((x) => String(x ?? "").trim()).filter(Boolean).join(", ");
/** The truck fields every ERP order already has belong to the first truck of the plan. */
const mainCarrier = (o: Rec): Carrier => ({
  mode: o.truck_assignment_mode || "permanent", truckId: o.truck_id || "", truckNumber: o.truck_number === "TO BE ASSIGNED" ? "" : o.truck_number || "", driverName: o.truck_driver_name || "", driverMobile: o.truck_driver_mobile || "", company: o.truck_transport_company || "", vehicleType: o.truck_vehicle_type || ""
});

export function orderWays(o: Rec): Way[] {
  const stages: Rec[] = Array.isArray(o.intermediate_stages) ? o.intermediate_stages : [];
  return [(o.transport_mode || "by_road") as Way, ...stages.map((s) => (s.onwardMode || "by_road") as Way)];
}

export function transportPlan(o: Rec): TransportPart[] {
  if (!o.loading_country_name && !o.receiving_country_name) return [];
  const stages: Rec[] = Array.isArray(o.intermediate_stages) ? o.intermediate_stages : [];
  const ways = orderWays(o);
  const stops = [
    { country: o.loading_country_name, place: o.loading_place, entry: "", exit: o.exit_border_port_name || o.loading_port_name },
    ...stages.map((s) => ({ country: s.countryName, place: "", entry: s.entryPoint, exit: s.exitPoint })),
    { country: o.receiving_country_name, place: o.receiving_place || o.final_destination_city, entry: o.entry_border_port_name || o.destination_port_name, exit: "" }
  ];
  const parts: Array<Omit<TransportPart, "carrier">> = [];
  const last = ways.length - 1;
  if (ways[0] !== "by_road") parts.push({ key: "to-port", way: "by_road", role: "to_port", from: node(stops[0].country, stops[0].place), to: stops[0].exit || "", carries: ways[0] === "by_sea" ? "leg-0" : undefined });
  ways.forEach((way, i) => {
    const a = stops[i], b = stops[i + 1];
    // inside a country a truck is needed when the goods come and go by other ways, at two different points
    if (i > 0 && way !== "by_road" && ways[i - 1] !== "by_road" && a.entry && a.exit && a.entry !== a.exit) parts.push({ key: `inside-${i}`, way: "by_road", role: "between_ports", from: a.entry, to: a.exit, carries: ways[i - 1] === "by_sea" ? `leg-${i - 1}` : undefined });
    const from = way === "by_road" ? (i === 0 ? node(a.country, a.place) : node(a.country, a.entry)) : a.exit || node(a.country, a.place);
    // a truck that goes on to a port or airport carries the goods up to there
    const onward = b.exit && ways[i + 1] && ways[i + 1] !== "by_road" ? b.exit : "";
    const to = way === "by_road" ? (i === last ? node(b.country, b.place) : node(b.country, onward || b.entry)) : b.entry || node(b.country, b.place);
    const near = way === "by_road" ? (i > 0 && ways[i - 1] === "by_sea" ? `leg-${i - 1}` : ways[i + 1] === "by_sea" ? `leg-${i + 1}` : undefined) : undefined;
    parts.push({ key: `leg-${i}`, way, role: "leg", from, to, leg: i, carries: near });
  });
  if (ways[last] !== "by_road") parts.push({ key: "from-port", way: "by_road", role: "from_port", from: stops.at(-1)!.entry || "", to: node(stops.at(-1)!.country, stops.at(-1)!.place), carries: ways[last] === "by_sea" ? `leg-${last}` : undefined });
  const main = parts.find((p) => p.way === "by_road")?.key;
  return parts.map((p) => ({ ...p, carrier: p.key === main ? { ...(o.carriers?.[p.key] ?? {}), ...mainCarrier(o) } : { ...(o.carriers?.[p.key] ?? {}) } }));
}

export const mainPartKey = (o: Rec) => transportPlan(o).find((p) => p.way === "by_road")?.key ?? "";
export const partsWithTruck = (o: Rec) => transportPlan(o).filter((p) => p.way === "by_road" && p.carrier.mode !== "later" && String(p.carrier.truckNumber || "").trim());
/** Truck parts where neither a truck nor "later" is chosen. */
export const partsWithoutTruck = (o: Rec) => transportPlan(o).filter((p) => p.way === "by_road" && p.carrier.mode !== "later" && !String(p.carrier.truckNumber || "").trim());
/** Sea parts whose container, seal or BL is not written yet: a reminder, since a BL comes only after loading. */
export const openContainers = (o: Rec) => transportPlan(o).filter((p) => p.way === "by_sea" && !(p.carrier.containerNo && p.carrier.sealNo && p.carrier.blNo));
export const containerOf = (o: Rec, part: TransportPart): Carrier | null => {
  const sea = part.carries ? transportPlan(o).find((p) => p.key === part.carries)?.carrier : null;
  return sea && (sea.containerNo || sea.sealNo || sea.blNo) ? sea : null;
};
