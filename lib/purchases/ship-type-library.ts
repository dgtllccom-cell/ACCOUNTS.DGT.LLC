import { SHIP_ROUTES, SHIP_TYPES, sameRoute, type ShipRoute, type ShipType } from "./booking-steps";

/**
 * Loading types (Settings → Loading Types): ways of shipping the users named themselves, kept ONCE for the whole ERP and offered in Purchase
 * Booking, Sales Booking and Loading. Stored as one JSON document in `app_settings`, like the Bill Report Details library.
 */
export const SHIP_TYPE_LIBRARY_KEY = "ship_type_library";
export const SHIP_TYPE_LIBRARY_MAX = 200;
export type ShipTypeEntry = { id: string; name: string; modes: ShipType[]; transit: boolean; createdAt: string; createdBy: string | null; createdByName: string | null };

/** A name and at least one way of travel; null when the input is not usable. */
export function cleanShipType(input: { name?: unknown; modes?: unknown; transit?: unknown } | null | undefined): ShipRoute | null {
  const name = String(input?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const given = Array.isArray(input?.modes) ? input.modes : [];
  const modes = SHIP_TYPES.filter((mode) => given.includes(mode));
  return name && modes.length ? { name, modes, transit: input?.transit === true } : null;
}

export function parseShipTypes(raw: unknown): ShipTypeEntry[] {
  let value = raw;
  if (typeof raw === "string") { try { value = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const clean = cleanShipType(item);
    return clean && typeof item.id === "string" ? [{ ...clean, id: item.id, createdAt: String(item.createdAt ?? ""), createdBy: item.createdBy ?? null, createdByName: item.createdByName ?? null }] : [];
  });
}

/** The same name is kept once, and never twice beside a built-in type. */
export function addShipType(list: ShipTypeEntry[], entry: ShipTypeEntry): { list: ShipTypeEntry[]; added: boolean } {
  if (SHIP_ROUTES.some((r) => sameRoute(r.name, entry.name)) || list.some((r) => sameRoute(r.name, entry.name))) return { list, added: false };
  return { list: [...list, entry].slice(-SHIP_TYPE_LIBRARY_MAX), added: true };
}

/** built-in types first, then the saved ones; each name once */
export function allShipTypes(...own: ReadonlyArray<readonly ShipRoute[]>): ShipRoute[] {
  const list: ShipRoute[] = [...SHIP_ROUTES];
  for (const route of own.flat()) if (route.name && !list.some((r) => sameRoute(r.name, route.name))) list.push(route);
  return list;
}
