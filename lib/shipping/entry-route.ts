/**
 * What a transport entry (BL, truck, air, train) knows beyond its plain fields: its way from the loading country over the transit countries
 * to the receiving country, the accounts behind its parties, and the containers of its goods. Kept in report_payload (`route`, `partyLinks`)
 * and on the goods lines, so no table changes. The plain fields every register, print and tracking page reads (loading_port, discharge_port,
 * etd, eta, container_number …) are written from here.
 */
import type { PartyLink, PartyRole } from "@/lib/purchases/loading-party-links";
import type { TransportPart, Way } from "@/lib/clearing/transport-plan";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm, EntryMode } from "@/lib/shipping/transport-entries";

type Rec = Record<string, any>;
export type Stop = { countryId: string; country: string; placeId: string; place: string; date: string };
export type TransitStop = { id: string; countryId: string; country: string; entryId: string; entry: string; entryDate: string; exitId: string; exit: string; exitDate: string; onward: Way };
export type EntryRoute = { loading: Stop; transit: TransitStop[]; receiving: Stop };
export type EntryParties = Partial<Record<PartyRole, PartyLink | null>>;

const s = (v: unknown) => String(v ?? "").trim(), day = (v: unknown) => s(v).slice(0, 10);
export const emptyStop = (): Stop => ({ countryId: "", country: "", placeId: "", place: "", date: "" });
export const emptyRoute = (): EntryRoute => ({ loading: emptyStop(), transit: [], receiving: emptyStop() });
export const newTransit = (onward: Way = "by_road"): TransitStop => ({ id: `t${Date.now()}${Math.round(Math.random() * 999)}`, countryId: "", country: "", entryId: "", entry: "", entryDate: "", exitId: "", exit: "", exitDate: "", onward });

/** The way of a saved entry. One written before the route was kept shows its ports, dates and countries. */
export function routeFromRecord(r: Rec): EntryRoute {
  const p: Rec = r.report_payload?.route ?? {}, names = s(r.report_payload?.booking?.routeCountry).split("/").map((x) => x.trim()).filter(Boolean);
  const stop = (x: Rec | undefined, country: string, place: unknown, date: unknown): Stop => ({ countryId: s(x?.countryId), country: s(x?.country) || country, placeId: s(x?.placeId), place: s(place), date: day(date) });
  return {
    loading: stop(p.loading, names[0] ?? "", r.loading_port, r.etd),
    transit: (Array.isArray(p.transit) ? p.transit : []).map((x: Rec, i: number) => ({ ...newTransit(), id: s(x.id) || `t${i}`, ...Object.fromEntries(["countryId", "country", "entryId", "entry", "entryDate", "exitId", "exit", "exitDate"].map((k) => [k, s(x[k])])), onward: (s(x.onward) || "by_road") as Way })),
    receiving: stop(p.receiving, names.length > 1 ? names.at(-1)! : "", r.discharge_port, r.eta)
  };
}

/** The countries at the two ends of one part of a customer order, as the order names them. */
export function routeFromOrder(o: Rec, part: TransportPart, f: Pick<EntryForm, "loadingPort" | "dischargePort" | "etd" | "eta">): EntryRoute {
  const stages: Rec[] = Array.isArray(o.intermediate_stages) ? o.intermediate_stages : [];
  const stops = [o.loading_country_name, ...stages.map((x) => x.countryName), o.receiving_country_name].map(s), last = stops.length - 1;
  const inside = /^inside-(\d+)$/.exec(part.key), at = part.role === "to_port" ? [0, 0] : part.role === "from_port" ? [last, last] : inside ? [Number(inside[1]), Number(inside[1])] : [part.leg ?? 0, (part.leg ?? 0) + 1];
  const place = (text: string, country: string) => { const t = s(text); return country && t.toLowerCase().endsWith(`, ${country.toLowerCase()}`) ? t.slice(0, -country.length - 2) : t; };
  const [from, to] = [stops[at[0]] ?? "", stops[at[1]] ?? ""];
  return { loading: { ...emptyStop(), country: from, place: place(f.loadingPort, from), date: f.etd }, transit: [], receiving: { ...emptyStop(), country: to, place: place(f.dischargePort, to), date: f.eta } };
}

/** The plain fields the route stands for. */
export const fieldsOfRoute = (r: EntryRoute): Pick<EntryForm, "loadingPort" | "dischargePort" | "etd" | "eta" | "routeCountry"> => ({
  loadingPort: r.loading.place, dischargePort: r.receiving.place, etd: r.loading.date, eta: r.receiving.date,
  routeCountry: [r.loading.country, ...r.transit.map((x) => x.country), r.receiving.country].filter(Boolean).filter((x, i, all) => x !== all[i - 1]).join(" / ")
});

/** The first date of the way that stands before the one written ahead of it. */
export function datesInOrder(r: EntryRoute): boolean {
  const all = [r.loading.date, ...r.transit.flatMap((x) => [x.entryDate, x.exitDate]), r.receiving.date].filter(Boolean);
  return all.every((d, i) => i === 0 || d >= all[i - 1]);
}
/** The way as one line: "Karachi Port, Pakistan → Chaman – Kandahar, Afghanistan → …". */
export const routeLine = (r: EntryRoute, arrow = " → ") => [
  [r.loading.place, r.loading.country].filter(Boolean).join(", "), ...r.transit.map((x) => [[x.entry, x.exit].filter(Boolean).join(" – "), x.country].filter(Boolean).join(", ")), [r.receiving.place, r.receiving.country].filter(Boolean).join(", ")
].filter(Boolean).join(arrow);

/* ---------------------------------------------------------------- containers */

/** The fields of an entry that are written on its goods, one container for each line. A plane carries none. */
export const CONTAINER_FIELDS: Record<EntryMode, { no: "containerNumber" | "carriedContainer"; type: boolean } | null> = { sea: { no: "containerNumber", type: true }, road: { no: "carriedContainer", type: false }, rail: { no: "carriedContainer", type: false }, air: null };
const each = (goods: readonly BlGoodsItem[], k: "containerNo" | "sealNo" | "containerType") => [...new Set(goods.map((g) => s(g[k])).filter(Boolean))].join(", ");

/**
 * The entry's container, seal and type, read from its goods. Without goods, or when an older entry holds several containers in one
 * field that no line could take, the entry keeps what it had.
 */
export function withContainers(mode: EntryMode, f: EntryForm, goods: readonly BlGoodsItem[]): EntryForm {
  const c = CONTAINER_FIELDS[mode];
  if (!c || !goods.length || (s(f[c.no]).includes(",") && !goods.some((g) => s(g.containerNo) || s(g.sealNo) || s(g.containerType)))) return f;
  return { ...f, [c.no]: each(goods, "containerNo"), sealNumber: each(goods, "sealNo"), ...(c.type ? { containerType: each(goods, "containerType") } : {}) };
}
/** Goods written before a line had its own container: the entry's container goes on them when it is one container only. */
export function goodsWithContainers(mode: EntryMode, f: EntryForm, goods: readonly BlGoodsItem[]): BlGoodsItem[] {
  const c = CONTAINER_FIELDS[mode], no = c ? s(f[c.no]) : "";
  if (!c || no.includes(",") || goods.some((g) => s(g.containerNo))) return [...goods];
  return goods.map((g) => ({ ...g, containerNo: no, sealNo: s(g.sealNo) || s(f.sealNumber), containerType: s(g.containerType) || (c.type ? s(f.containerType) : "") }));
}
