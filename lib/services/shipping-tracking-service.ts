/**
 * Tracking of the Shipping side: customer orders together with the BL, truck, air and train entries. Orders follow the scope rule of the
 * tracking list; entries follow the rule of their own registers, so nobody sees or changes here what the register would not give him.
 */
import { randomUUID } from "node:crypto";
import type { ErpSession } from "@/lib/auth/session";
import { ApiClientError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { authorizeTrackingWrite } from "@/lib/api/tracking-access";
import { withLocalPg, withReadPg } from "@/lib/db/local-postgres";
import { withFlow } from "@/lib/clearing/order-flow";
import { orderEvents, type OrderEvent } from "@/lib/clearing/order-stages";
import { t } from "@/lib/i18n/ui";
import { clearingAgentCondition, isClearingMenu } from "@/lib/permissions/clearing-menu";
import { hasRolePermission, isGlobalSession } from "@/lib/permissions/middleware";
import { isBusinessDomainOnly } from "@/lib/permissions/shipping-explicit-gate";
import { shipmentTrackingService } from "@/lib/services/shipment-tracking-service";
import { canTouchEntry } from "@/lib/shipping/entry-access";
import { board, entryLine, happened, key, linkEntries, orderLine, positionOfEvent, positionsOfEntry, statusAfter, type Position, type TrackBoard, type TrackLine, type TrackStep } from "@/lib/shipping/tracking-lines";
import { TRACKING_EVENT_CODES, type TrackingEventCode } from "@/lib/types/shipment-tracking";

type Rec = Record<string, any>;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOBODY = "00000000-0000-0000-0000-000000000000";
const word = (session: ErpSession, k: string, f: string) => t(session.preferredLanguage, `trks.${k}` as never, f);
const notFound = (session: ErpSession) => new ApiClientError(word(session, "err_not_found", "This shipment was not found."), { status: 404, code: "TRACKING_NOT_FOUND" });

/** The entries of a register are open to a login of the Shipping side that may read shipping records. */
const mayReadEntries = (s: ErpSession) => !isBusinessDomainOnly(s) && hasRolePermission(s, "shipping_records", "read");
/** The rule of GET /api/erp/shipping/bl-records, in SQL. */
function entryScope(sql: any, s: ErpSession) {
  if (!mayReadEntries(s)) return sql`FALSE`;
  const agent = Boolean(s.isShippingScoped) || isClearingMenu(s), ids = s.clearingAgentIds.length ? s.clearingAgentIds : [NOBODY];
  const own = agent ? sql`b.clearing_agent_id = ANY(${ids}::uuid[])` : sql`TRUE`, place = !agent || isClearingMenu(s) || !s.clearingAgentIds.length ? sqlScopeCondition(sql, sessionSqlScope(s), "b") : sql`TRUE`;
  const line = !isGlobalSession(s) && s.shippingLineIds?.length ? sql`b.shipping_line_id = ANY(${s.shippingLineIds}::uuid[])` : sql`TRUE`;
  return sql`${own} AND ${place} AND ${line}`;
}
const orderScope = (sql: any, s: ErpSession) => sql`o.deleted_at IS NULL AND ${sqlScopeCondition(sql, sessionSqlScope(s), "o")} AND ${clearingAgentCondition(sql, s, "o.clearing_agent_id")}`;

const readOrders = (sql: any, s: ErpSession, only: any) => sql`
  SELECT o.*, coalesce(cb.name, mb.name) AS branch_name, c.name AS branch_country, p.full_name AS created_by_name
  FROM public.clearing_customer_orders o
  LEFT JOIN public.city_branches cb ON cb.id = o.city_branch_id LEFT JOIN public.country_branches mb ON mb.id = o.country_branch_id
  LEFT JOIN public.countries c ON c.id = coalesce(cb.country_id, mb.country_id, o.country_id) LEFT JOIN public.profiles p ON p.id = o.created_by
  WHERE ${orderScope(sql, s)} AND ${only} ORDER BY o.created_at DESC`;
const readLegs = (sql: any, ids: string[]) => sql`
  SELECT l.*, sl.name AS shipping_line_name FROM public.clearing_customer_order_legs l LEFT JOIN public.shipping_lines sl ON sl.id = l.shipping_line_id AND sl.deleted_at IS NULL
  WHERE l.deleted_at IS NULL AND l.order_id = ANY(${ids}::uuid[]) ORDER BY l.order_id, l.leg_no`;
const readEntries = (sql: any, s: ErpSession, only: any) => sql`
  SELECT b.id, b.country_id, b.country_branch_id, b.city_branch_id, b.clearing_agent_id, b.shipping_line_id, b.shipping_line_name, b.bl_number, b.container_number, b.vessel_name, b.voyage_number, b.loading_port, b.discharge_port,
    b.eta, b.etd, b.shipment_status, b.report_payload, b.order_id, b.leg_id, b.created_at, b.purchase_order_id, b.sales_order_id, b.loading_record_id,
    coalesce(cb.name, mb.name) AS branch_name, c.name AS branch_country, p.full_name AS created_by_name
  FROM public.shipping_bl_records b
  LEFT JOIN public.city_branches cb ON cb.id = b.city_branch_id LEFT JOIN public.country_branches mb ON mb.id = b.country_branch_id
  LEFT JOIN public.countries c ON c.id = coalesce(cb.country_id, mb.country_id, b.country_id) LEFT JOIN public.profiles p ON p.id = b.created_by
  WHERE b.deleted_at IS NULL AND b.purchase_order_id IS NULL AND b.sales_order_id IS NULL AND b.loading_record_id IS NULL AND ${entryScope(sql, s)} AND ${only} ORDER BY b.created_at DESC`;
/** `all`: every event of the orders; otherwise the newest one that has happened and says where the goods are, which is all the register needs */
const readEvents = (sql: any, ids: string[], all: boolean) => sql`
  SELECT ${all ? sql`` : sql`DISTINCT ON (e.order_id)`} e.id, e.order_id, e.event_code, e.location_name, e.event_time, e.status, e.remarks, e.eta, p.full_name AS by_name
  FROM public.shipment_tracking_events e LEFT JOIN public.profiles p ON p.id = e.created_by
  WHERE e.deleted_at IS NULL AND e.order_id = ANY(${ids}::uuid[]) ${all ? sql`` : sql`AND e.status <> 'scheduled' AND e.event_time <= now() AND NOT (e.event_code = 'vessel_voyage_change' AND (coalesce(e.location_name, '') = '' OR e.remarks LIKE 'Status updated to %'))`}
  ORDER BY e.order_id, e.event_time DESC, e.created_at DESC`;

const group = (l: Rec[]) => l.reduce<Map<string, Rec[]>>((m, r) => m.set(String(r.order_id), [...(m.get(String(r.order_id)) ?? []), r]), new Map());
const real = (l: Array<Position | null>) => l.filter((p): p is Position => p !== null);

export type TrackMessage = { id: string; at: string; by: string; position?: Position; event?: OrderEvent; written?: boolean };
export type TrackDetail = { line: TrackLine; steps: TrackStep[]; messages: TrackMessage[]; canWrite: boolean };

async function linesOf(session: ErpSession): Promise<TrackLine[]> {
  const lines = await withReadPg(async (sql) => {
    const [orders, entries] = (await Promise.all([readOrders(sql, session, sql`TRUE`), readEntries(sql, session, sql`TRUE`)])) as [Rec[], Rec[]], ids = orders.map((o) => String(o.id));
    const [legs, events] = (ids.length ? await Promise.all([readLegs(sql, ids), readEvents(sql, ids, false)]) : [[], []]) as [Rec[], Rec[]];
    const { linked, alone } = linkEntries(orders, legs, entries), legsOf = group(legs), eventsOf = group(events);
    return [
      ...orders.map((o) => { const id = String(o.id), mine = linked.get(id) ?? []; return orderLine(withFlow(o), legsOf.get(id) ?? [], mine, [...real((eventsOf.get(id) ?? []).map(positionOfEvent)), ...mine.flatMap(positionsOfEntry)]).line; }),
      ...alone.map((r) => entryLine(r).line)
    ];
  });
  if (!lines) throw new Error("DATABASE_URL is required for shipment tracking.");
  return lines;
}
export async function trackingBoard(session: ErpSession, f: { q?: string; way?: string; tone?: string; limit?: number }): Promise<TrackBoard> { return board(await linesOf(session), f); }

const passes = (check: () => void) => { try { check(); return true; } catch { return false; } };
/** An order that is found is in the scope already; writing on it needs the right the event route always asked for. */
const mayWriteOrder = (session: ErpSession) => passes(() => authorizeTrackingWrite(session));
/** The checks of PATCH /api/erp/shipping/bl-records. */
const mayWriteEntry = (session: ErpSession, r: Rec) => canTouchEntry(session, r) && passes(() => authorizeApiScope(session, { resource: "shipping_records", action: "update", countryId: r.country_id, countryBranchId: r.country_branch_id, cityBranchId: r.city_branch_id }));

/** One shipment by its id or its number: an order, or an entry. An entry of an order this login sees opens that order. */
async function find(sql: any, session: ErpSession, idOrNo: string): Promise<{ order: Rec; legs: Rec[]; entries: Rec[] } | { order: null; entry: Rec } | null> {
  const wanted = idOrNo.trim(), isId = UUID.test(wanted);
  const withLegs = async (order: Rec) => {
    const legs = (await readLegs(sql, [order.id])) as Rec[], legIds = legs.map((l) => l.id), numbers = legs.map((l) => key(l.bl_number)).filter(Boolean);
    const near = (await readEntries(sql, session, sql`(b.order_id = ${order.id} OR b.report_payload->>'orderId' = ${String(order.id)} OR lower(b.report_payload->>'orderNo') = ${String(order.order_no).toLowerCase()} OR b.leg_id = ANY(${legIds}::uuid[]) OR regexp_replace(lower(b.bl_number), '[\\s\\-_/.,]+', '', 'g') = ANY(${numbers}::text[]))`)) as Rec[];
    return { order, legs, entries: linkEntries([order], legs, near).linked.get(String(order.id)) ?? [] };
  };
  const [order] = (await readOrders(sql, session, isId ? sql`o.id = ${wanted}::uuid` : sql`lower(o.order_no) = ${wanted.toLowerCase()}`)) as Rec[];
  if (order) return withLegs(order);
  const [entry] = (await readEntries(sql, session, isId ? sql`b.id = ${wanted}::uuid` : sql`lower(b.bl_number) = ${wanted.toLowerCase()}`)) as Rec[];
  if (!entry) return null;
  const p = entry.report_payload ?? {}, parents = (await readOrders(sql, session, sql`(o.id::text = ANY(${[entry.order_id, p.orderId].filter(Boolean).map(String)}::text[]) OR lower(o.order_no) = ${String(p.orderNo ?? "").toLowerCase()}
    OR EXISTS (SELECT 1 FROM public.clearing_customer_order_legs l WHERE l.order_id = o.id AND l.deleted_at IS NULL AND (l.id = ${entry.leg_id} OR regexp_replace(lower(l.bl_number), '[\\s\\-_/.,]+', '', 'g') = ${key(entry.bl_number)})))`)) as Rec[];
  for (const o of parents) { const whole = await withLegs(o); if (whole.entries.some((r) => r.id === entry.id)) return whole; }
  return { order: null, entry };
}

export async function trackingDetail(session: ErpSession, idOrNo: string): Promise<TrackDetail | null> {
  return withReadPg(async (sql) => {
    const found = await find(sql, session, idOrNo);
    if (!found) return null;
    const told = (l: Position[]): TrackMessage[] => l.map((p) => ({ id: p.id, at: p.at, by: p.by, position: p })), newest = (l: TrackMessage[]) => l.sort((a, b) => b.at.localeCompare(a.at));
    if (!found.order) {
      const r = found.entry;
      return { ...entryLine(r), canWrite: r.shipment_status !== "cancelled" && mayWriteEntry(session, r), messages: newest([...told(positionsOfEntry(r)), { id: "written", at: new Date(r.created_at).toISOString(), by: r.created_by_name ?? "", written: true }]) };
    }
    const order = withFlow(found.order), positions = [...real(((await readEvents(sql, [found.order.id], true)) as Rec[]).map(positionOfEvent)), ...found.entries.flatMap(positionsOfEntry)];
    // bills are not a matter of where the goods are
    const events = orderEvents(order).filter((e) => !e.what.startsWith("bill"));
    return { ...orderLine(order, found.legs, found.entries, positions), canWrite: mayWriteOrder(session), messages: newest([...told(happened(positions)), ...events.map((e) => ({ id: e.id, at: e.at, by: e.by, event: e }))]) };
  });
}

export type PositionInput = { code?: unknown; place?: unknown; at?: unknown; note?: unknown; eta?: unknown };
function read(session: ErpSession, i: PositionInput) {
  const bad = (k: string, f: string) => new ApiClientError(word(session, k, f), { status: 400, code: "BAD_POSITION" });
  const place = String(i.place ?? "").trim().slice(0, 200), note = String(i.note ?? "").trim().slice(0, 1000), at = i.at ? new Date(String(i.at)) : new Date(), eta = String(i.eta ?? "").trim();
  if (!TRACKING_EVENT_CODES.includes(i.code as TrackingEventCode)) throw bad("err_code", "Choose what happened.");
  if (!place) throw bad("err_place", "Write the place.");
  // a clock that is a few minutes fast is not a wrong time
  if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 5 * 60_000) throw bad("err_time", "The time cannot be in the future.");
  if (eta && (!/^\d{4}-\d{2}-\d{2}$/.test(eta) || Number.isNaN(new Date(eta).getTime()))) throw bad("err_date", "The arrival date is not a valid date.");
  return { code: i.code as TrackingEventCode, place, note, at: at.toISOString(), eta };
}

/**
 * Writes a new position. An order keeps it in shipment_tracking_events, as before. An entry without an order keeps it in its own
 * report_payload.tracking, under the checks of changing that entry; its status moves forward with it. Returns the entry before and after
 * for the audit log, or null for an order.
 */
export async function writePosition(session: ErpSession, idOrNo: string, input: PositionInput): Promise<{ before: Rec; after: Rec } | null> {
  const p = read(session, input), found = await withReadPg((sql) => find(sql, session, idOrNo));
  if (!found) throw notFound(session);
  if (found.order) {
    if (!mayWriteOrder(session)) throw new ApiClientError(word(session, "err_not_allowed", "Your login may not write a position here."), { status: 403, code: "FORBIDDEN" });
    await shipmentTrackingService.recordTrackingEvent({ orderId: String(found.order.id), eventCode: p.code, locationName: p.place, eventTime: p.at, remarks: p.note || undefined, eta: p.eta || undefined }, session);
    return null;
  }
  if (!mayWriteEntry(session, found.entry)) throw new ApiClientError(word(session, "err_not_allowed", "Your login may not write a position here."), { status: 403, code: "FORBIDDEN" });
  return withLocalPg((sql) => sql.begin(async (tx: any) => {
    const [before] = (await tx`SELECT id, shipment_status, eta, etd, report_payload->'tracking' AS tracking FROM public.shipping_bl_records WHERE id = ${found.entry.id} AND deleted_at IS NULL FOR UPDATE`) as Rec[];
    if (!before) throw notFound(session);
    if (before.shipment_status === "cancelled") throw new ApiClientError(word(session, "err_cancelled", "This entry is cancelled. No position can be written."), { status: 409, code: "CANCELLED" });
    if (p.eta && before.etd && p.eta < new Date(before.etd).toISOString().slice(0, 10)) throw new ApiClientError(t(session.preferredLanguage, "ble.err_eta_etd", "ETA (Arrival Date) must be on or after ETD (Departure Date)"), { status: 400, code: "BAD_POSITION" });
    const position = { id: randomUUID(), at: p.at, code: p.code, place: p.place, note: p.note, by: session.fullName ?? "", byId: session.userId, writtenAt: new Date().toISOString(), ...(p.eta ? { eta: p.eta } : {}) }, list = [...(Array.isArray(before.tracking) ? before.tracking : []), position];
    const [after] = (await tx`
      UPDATE public.shipping_bl_records SET report_payload = jsonb_set(coalesce(report_payload, '{}'::jsonb), '{tracking}', ${tx.json(list)}::jsonb), shipment_status = ${statusAfter(before.shipment_status, p.code)}, eta = coalesce(${p.eta || null}::date, eta), updated_at = now()
      WHERE id = ${before.id} RETURNING id, shipment_status, eta, report_payload->'tracking' AS tracking`) as Rec[];
    return { before, after };
  })) as Promise<{ before: Rec; after: Rec } | null>;
}
