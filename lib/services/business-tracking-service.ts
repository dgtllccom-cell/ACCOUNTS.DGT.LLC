/**
 * Business tracking, read only: every load of the business that travels, in one list, whatever screen it was entered on.
 *   purchase booking loadings, truck entries of local purchases, sales loadings, goods transfers on a truck, and shipments that the
 *   business handed over to the shipping side (nothing else of the shipping side).
 * Each kind keeps the permission and the country / branch scope of its own screen, plus the loads that were handed to the login in the
 * P/S lane. Nothing is written: status and position are changed only where they already are (lane, loading page, shipment milestones).
 * No money leaves this file.
 */
import { withLocalPg } from "@/lib/db/local-postgres";
import type { ErpSession } from "@/lib/auth/session";
import { authorizeApiScope, authorizeLogistics, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { authorizeTrackingRead } from "@/lib/api/tracking-access";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { documentScope } from "@/lib/sales/loading-sql";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { allowedNextStatuses, isModuleDestination, type LaneStatus } from "@/lib/purchases/lane-rules";
import { readTransitStops } from "@/lib/purchases/loading-party-links";
import { getLaneLoad, laneScopeSql } from "@/lib/services/purchase-lane-service";
import { shipmentTrackingService } from "@/lib/services/shipment-tracking-service";
import { listWarehouseTransferJournal } from "@/lib/services/warehouse-transfer-journal-read";
import { buildLine, day, first, joined, key, lineMatches, list, num, rec, wayFrom, type LaneFacts, type RawLoad, type Rec, type ShipmentEvent, type TrackLine, type TrackMessage } from "@/lib/purchases/business-tracking";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = any;
/** newest loads read of each kind, unfinished ones first; more than that is found by searching */
export const TRACKING_LIMIT = 800;
export type TrackingFilter = { q?: string; /** a load of the P/S lane (old links) */ laneId?: string; /** one line of this list */ line?: string };
export type TrackingDetail = { line: TrackLine; messages: TrackMessage[]; /** the lane's own next steps, when this login may set them */ lane: { id: string; next: LaneStatus[] } | null };

/** The session narrowed to one permission, or null when the login does not have it. */
function allowed(session: ErpSession, ask: (s: ErpSession) => void): ErpSession | null {
  const own = { ...session };
  try { ask(own); return own; } catch (e) { if (e instanceof ErpPermissionError) return null; throw e; }
}
type Readers = { buy: ErpSession | null; purchases: ErpSession | null; sales: ErpSession | null; shipments: ErpSession | null };
export const trackingReaders = (session: ErpSession): Readers => ({
  buy: allowed(session, (s) => authorizeLogistics(s, { action: "read" })),
  purchases: allowed(session, (s) => authorizeApiScope(s, { resource: "purchases", action: "read" })),
  sales: allowed(session, (s) => authorizeApiScope(s, { resource: "sales", action: "read" })),
  shipments: allowed(session, authorizeTrackingRead),
});

/** What to read: a search, all of some bills (the loads a shipment may belong to), or the bill of one load. */
type Ask = { /** null = no search, only the bills */ q: string | null; orders: string[]; id?: string };
const like = (sql: Sql, text: Sql, q: string | null) => (q === null ? sql`false` : q ? sql`regexp_replace(lower(${text}), '[\\s\\-_/.,]+', '', 'g') like ${`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`}` : sql`true`);
/** form_data is kept as an object, in older rows as text that holds one */
const form = (sql: Sql, col: string) => sql`case when jsonb_typeof(${sql.unsafe(col)}) = 'string' then (case when ${sql.unsafe(col)} #>> '{}' like '{%' then (${sql.unsafe(col)} #>> '{}')::jsonb end) else ${sql.unsafe(col)} end`;
const placeNames = (sql: Sql, alias: string) => sql`(select c.name from public.countries c where c.id = ${sql.unsafe(alias)}.country_id) as country, coalesce(
  (select b.name from public.city_branches b where b.id = ${sql.unsafe(alias)}.city_branch_id), (select b.name from public.country_branches b where b.id = ${sql.unsafe(alias)}.country_branch_id)) as branch`;
const person = (sql: Sql, id: string) => sql`(select p.full_name from public.profiles p where p.id = ${sql.unsafe(id)})`;
const handedToMe = (sql: Sql, s: ErpSession, types: string[], source: string) => sql`exists (select 1 from public.purchase_lane_loads l where l.source_type = any(${types}::text[]) and l.source_id = ${sql.unsafe(source)} and l.deleted_at is null and ${laneScopeSql(sql, s, "l")})`;

const blank = (): Omit<RawLoad, "id" | "source" | "kind"> => ({
  no: "", loadingNo: "", date: "", party: "", goods: "", qty: 0, unit: "", gross: 0, net: 0, way: null, container: "", bl: "", seal: "", vessel: "", voyage: "", truck: "", driver: "", mobile: "", flight: "", awb: "", rail: "", carrier: "",
  from: "", to: "", stops: [], departure: "", eta: "", loadedBy: "", left: false, arrivedOn: "", customs: "", customsOn: "", finished: false, finishedOn: "", finishedBy: "", finishedPlace: "", part: null, shift: null, lane: null, events: [],
  country: "", branch: "", links: [], orderId: "", shipmentNo: "",
});

async function readBookings(sql: Sql, s: ErpSession, { q, orders, id }: Ask): Promise<RawLoad[]> {
  const scope = sessionSqlScope(s), mine = sqlScopeCondition(sql, scope, "plr");
  const rows = await sql`
    select to_jsonb(plr) as r, (${mine}) as own, ${placeNames(sql, "plr")}, ${person(sql, "plr.created_by")} as loaded_by, ${person(sql, "plr.received_by")} as received_name,
      (select coalesce(w.warehouse_name, w.warehouse_code) from public.warehouses w where w.id = plr.receiving_warehouse_id) as store, f.fd->'form' as form, f.fd->'goodsEntries'->0->>'goodsName' as goods0
    from public.purchase_loading_records plr
    left join public.purchase_orders po on po.id = plr.purchase_order_id
    left join lateral (select ${form(sql, "po.form_data")} as fd) f on true
    where plr.deleted_at is null and coalesce(plr.loading_status, '') <> 'cancelled' and coalesce(plr.loaded_quantity, 0) > 0
      and (${mine} or ${handedToMe(sql, s, ["purchase_booking"], "plr.id")})
      and (${id ? sql`plr.id = ${id}::uuid or plr.purchase_order_id = (select one.purchase_order_id from public.purchase_loading_records one where one.id = ${id}::uuid)` : sql`${like(sql, sql`concat_ws(' ', to_jsonb(plr)::text, f.fd->>'form', f.fd->>'goodsEntries')`, q)} or plr.purchase_order_id = any(${orders}::uuid[])`})
    order by (plr.loading_status = 'received'), plr.created_at desc, plr.id limit ${TRACKING_LIMIT + 1}`;
  return rows.map((x: Rec): RawLoad => {
    const r = rec(x.r), p = rec(r.report_payload), f = rec(x.form), dest = rec(p.destination), out = rec(rec(dest.export).fields), shift = rec(dest.shift);
    const sentOn = rec(list(p.consignmentTransfers).at(-1)), got = num(r.received_quantity) + num(r.damaged_quantity) + num(r.shortage_quantity), received = r.loading_status === "received";
    const parts = { container: first(r.container_number, p.containerNumber), bl: first(r.bl_number, p.blNumber), vessel: first(r.vessel_name, p.vesselName), truck: first(r.vehicle_no, p.truckNo, p.vehicleNo), awb: first(r.awb_number, p.awbNumber), flight: first(r.flight_details, p.flightDetails), rail: first(r.rail_reference, p.railReference) };
    return {
      ...blank(), ...parts, id: `booking:${r.id}`, source: "booking", kind: "purchase", orderId: String(r.purchase_order_id ?? ""), no: first(r.purchase_order_no, r.loading_record_no), loadingNo: first(r.loading_record_no), date: day(r.loaded_at) || day(r.created_at),
      party: first(f.supplierName, f.salesAccountName, f.purchaseAccountName), goods: first(p.goodsName, x.goods0, f.goodsName), qty: num(r.loaded_quantity), unit: first(p.qtyName, f.qtyName, f.quantityUnit), gross: num(r.gross_weight ?? p.grossWeight), net: num(r.net_weight ?? p.netWeight),
      way: wayFrom([r.transport_mode, p.transportMode, p.loadingMode, rec(dest.export).mode, f.shippingMode, f.transportMode], parts), seal: first(r.seal_number), voyage: first(r.voyage_no), driver: first(r.driver_name, p.driverName), mobile: first(r.driver_mobile, p.driverMobile, p.driverPhone),
      carrier: first(r.shipping_line, r.carrier_name, r.transport_company),
      from: joined(first(r.origin_text, p.loadingPort, r.loading_location, f.loadingPort, f.exitPort), first(p.loadingCountry, f.loadingCountry, f.originCountry)),
      to: joined(first(r.destination_text, p.receivingPort, r.receiving_location, out.portOfUnloading, out.toStation, out.toAirport, f.receivedPort, f.destinationPort, rec(dest.warehouse).name), first(p.receivingCountry, out.destinationCountry, f.receivedCountry, f.destinationCountry)),
      stops: readTransitStops(p).map((t) => ({ place: joined(t.locationName, t.countryName), date: day(t.date) })), departure: day(r.departure_date) || day(p.departureDate), eta: day(r.expected_arrival_date) || day(p.expectedArrival) || day(p.expectedArrivalDate),
      loadedBy: first(x.loaded_by), left: ["dispatched", "in_transit"].includes(r.loading_status), arrivedOn: day(r.actual_arrival_date), customs: r.customs_status === "cleared" ? "cleared" : r.customs_status === "submitted" ? "submitted" : "", customsOn: first(r.customs_cleared_at),
      finished: received, finishedOn: received ? first(r.received_at, sentOn.at) : "", finishedBy: first(x.received_name, sentOn.userName), finishedPlace: first(x.store, sentOn.warehouseName), part: !received && got > 0 ? { done: got, of: num(r.loaded_quantity) } : null,
      shift: dest.kind === "shift" && first(shift.toTruckNo) ? { truck: first(shift.toTruckNo), mobile: first(shift.toDriverMobile), date: day(shift.date) } : null, country: first(x.country), branch: first(x.branch, x.country),
      links: [{ key: "loading", href: `/dashboard/purchase/purchase-loading-records/${r.id}` }, ...(x.own && r.purchase_order_id ? [{ key: "bill" as const, href: `/dashboard/purchase/purchase-order/view?id=${r.purchase_order_id}` }] : [])],
    };
  });
}

async function readLocal(sql: Sql, s: ErpSession, q: string, id?: string): Promise<RawLoad[]> {
  const mine = sqlScopeCondition(sql, sessionSqlScope(s), "lp"), staff = !s.isSuperAdmin && s.roles.length > 0 && s.roles.every((r) => r === "staff_user");
  const rows = await sql`
    select to_jsonb(lp) as r, d.details, ${placeNames(sql, "lp")},
      (select jsonb_build_object('done', coalesce(sum(t.qty), 0), 'at', max(coalesce(t.completed_at, t.created_at))) from public.goods_transfers t where t.local_purchase_id = lp.id and t.status in ('received', 'completed')
        and t.transport->>'flow' is not null and t.transport->>'direct' is distinct from 'true') as moved
    from public.local_purchases lp left join lateral (select ${form(sql, "lp.loading_details")} as details) d on true
    where lp.deleted_at is null and jsonb_typeof(d.details->'entries') = 'array' and jsonb_array_length(d.details->'entries') > 0
      and ((${mine} ${staff ? sql`and lp.created_by = ${s.userId}::uuid` : sql``}) or ${handedToMe(sql, s, ["local_purchase"], "lp.id")})
      and (${id ? sql`lp.id = ${id}::uuid` : like(sql, sql`to_jsonb(lp)::text`, q)})
    order by coalesce(lp.updated_at, lp.created_at) desc, lp.id limit ${TRACKING_LIMIT + 1}`;
  return rows.flatMap((x: Rec): RawLoad[] => {
    const r = rec(x.r), entries = list(rec(x.details).entries).map(rec), moved = rec(x.moved), all = entries.reduce((a, e) => a + num(e.loadedQuantity), 0), done = num(moved.done), no = first(r.journal_serial_no, r.manual_bill_no, r.entry_serial, String(r.id).slice(0, 8));
    return entries.flatMap((e, i): RawLoad[] => {
      const qty = num(e.loadedQuantity); if (!(qty > 0)) return [];
      const dest = rec(e.destination), out = rec(rec(dest.export).fields), shift = rec(dest.shift), sent = list(e.consignmentTransfers).map(rec), gone = sent.reduce((a, t) => a + num(t.qty), 0), lastSent = sent.at(-1) ?? {};
      // the bill's receipts are not written per truck: a truck is finished when all that was loaded was received, before that a part of the bill was
      const finished = gone >= qty - 0.00005 || (all > 0 && done >= all - 0.00005), route = String(e.route ?? "").split("→").map((p) => p.trim());
      const parts = { container: first(e.containerNo, out.containerNo, CONTAINER_LIKE.test(String(e.blOrContainerNo ?? "")) ? e.blOrContainerNo : ""), bl: first(e.blNo, out.blNo), vessel: first(out.vesselVoyage), truck: first(out.exportTruckNo, e.truckNo), awb: first(out.awbNo), flight: first(out.flightNo), rail: joined(out.trainNo, out.wagonNo) };
      return [{
        ...blank(), ...parts, id: `local:${r.id}:${first(e.id, String(i))}`, source: "local", kind: "local_purchase", orderId: String(r.id), no, loadingNo: first(e.loadingNumber, `${no}-${i + 1}`), date: day(e.loadingDate) || day(e.createdAt),
        party: first(r.supplier_name), goods: first(e.goodsName, r.goods_name), qty, unit: first(e.quantityName, r.quantity_name), gross: num(e.grossWeight), net: num(e.netWeight),
        way: wayFrom([rec(dest.export).mode, dest.kind === "warehouse" || dest.kind === "shift" ? "road" : "", r.shipping_mode], parts), seal: first(out.sealNo), driver: first(e.driverName), mobile: first(out.driverMobile, e.driverMobile, e.driverPhone),
        from: first(out.portOfLoading, out.fromStation, out.fromAirport, route.length > 1 && route[0] !== "Local" ? route[0] : "", r.origin_country_name !== "Local" ? r.origin_country_name : ""),
        to: first(out.portOfUnloading, out.destinationCountry, out.toStation, out.toAirport, rec(dest.warehouse).name, dest.kind !== "shift" && route.length > 1 && route[1] !== "Warehouse" ? route[1] : "", r.warehouse_name),
        loadedBy: first(e.responsibleUser), enteredAt: first(e.createdAt), finished, finishedOn: finished ? first(gone >= qty - 0.00005 && lastSent.at, moved.at) : "", finishedBy: finished ? first(gone >= qty - 0.00005 && lastSent.userName) : "", finishedPlace: first(lastSent.warehouseName),
        part: finished ? null : gone > 0 ? { done: gone, of: qty } : null, shift: dest.kind === "shift" && first(shift.toTruckNo) ? { truck: first(shift.toTruckNo), mobile: first(shift.toDriverMobile), date: day(shift.date) } : null,
        country: first(x.country), branch: first(x.branch, x.country), links: [{ key: "loading", href: `/dashboard/purchase/local-purchase-loading?billId=${r.id}` }, { key: "bill", href: `/dashboard/purchase/local-purchase/${r.id}` }],
      }];
    });
  });
}
const CONTAINER_LIKE = /^[A-Z]{4}[\s-]?\d{6,7}$/i;

async function readSales(sql: Sql, s: ErpSession, { q, orders, id }: Ask): Promise<RawLoad[]> {
  const mine = sqlScopeCondition(sql, sessionSqlScope(s), "o");
  const rows = await sql`
    select to_jsonb(l) as r, o.id as order_id, o.sales_order_no, o.customer_name, (${mine}) as own, (${documentScope(sql, "local")}) as local, f.fd->'form' as form, ${placeNames(sql, "o")}
    from public.sales_loading_records l join public.sales_orders o on o.id = l.sales_order_id and o.deleted_at is null left join lateral (select ${form(sql, "o.form_data")} as fd) f on true
    where (${mine} or ${handedToMe(sql, s, ["sales_booking", "local_sales"], "l.id")})
      and (${id ? sql`l.sales_order_id = (select one.sales_order_id from public.sales_loading_records one where one.id = ${id}::uuid)` : sql`${like(sql, sql`concat_ws(' ', to_jsonb(l)::text, o.sales_order_no, o.customer_name, f.fd->>'form')`, q)} or o.id = any(${orders}::uuid[])`})
    order by (l.received_date is not null), l.created_at desc, l.id limit ${TRACKING_LIMIT + 1}`;
  return rows.map((x: Rec): RawLoad => {
    const r = rec(x.r), d = rec(r.details), f = rec(x.form), goods = list(r.goods).map(rec), dest = rec(d.destination), out = rec(rec(dest.export).fields), isTruck = r.container_type === "Truck", shift = rec(dest.shift), sum = (k: string) => goods.reduce((a, g) => a + num(g[k]), 0);
    const parts = { container: isTruck ? first(out.containerNo) : first(r.container_number), bl: first(d.bl, out.blNo), vessel: first(d.vessel, out.vesselVoyage), truck: first(d.vehicle, isTruck ? r.container_number : ""), awb: first(d.awb, out.awbNo), flight: first(d.flight, out.flightNo), rail: first(d.rail, joined(out.trainNo, out.wagonNo)) };
    return {
      ...blank(), ...parts, id: `sale:${r.id}`, source: x.local ? "local_sale" : "sale", kind: "sale", orderId: String(x.order_id), no: first(x.sales_order_no, r.sales_booking_no), loadingNo: `LE-${String(r.entry_no).padStart(6, "0")}`, date: day(r.loading_date),
      party: first(x.customer_name, f.customerAccountName), goods: joined(...goods.map((g) => g.goods)), qty: sum("quantity"), unit: first(...goods.map((g) => g.unit)), gross: sum("gross"), net: sum("net"),
      way: wayFrom([d.transportMode, rec(dest.export).mode, d.loadingMode, dest.kind === "warehouse" || dest.kind === "shift" ? "road" : "", isTruck ? "truck" : "", f.shippingMode, f.transportMode], parts),
      seal: first(d.seal, out.sealNo), voyage: first(d.voyage), driver: first(d.driver), mobile: first(d.driverMobile), carrier: first(d.shippingLine, d.transportCompany),
      from: joined(first(d.loadingPort, out.portOfLoading, out.fromStation, out.fromAirport), first(d.loadingCountry)), to: joined(first(d.receivedPort, out.portOfUnloading, out.toStation, out.toAirport, rec(dest.warehouse).name), first(d.receivedCountry, out.destinationCountry)),
      departure: day(d.departureDate), eta: day(d.expectedArrival), loadedBy: first(r.created_by_name), finished: Boolean(r.received_date), finishedOn: day(r.received_date),
      shift: dest.kind === "shift" && first(shift.toTruckNo) ? { truck: first(shift.toTruckNo), mobile: first(shift.toDriverMobile), date: day(shift.date) } : null, country: first(x.country), branch: first(x.branch, x.country),
      links: x.own ? [{ key: "loading", href: `/dashboard/sales/sales-loading?source=${x.local ? "local" : "booking"}` }, { key: "bill", href: `/dashboard/sales/sales-order/view?id=${x.order_id}` }] : [],
    };
  });
}

/** Older sales went to the lane as one load for the whole bill, without a loading entry of their own. */
async function readSalesLanes(sql: Sql, s: ErpSession, q: string, id?: string): Promise<RawLoad[]> {
  const rows = await sql`
    select to_jsonb(l) as r, o.form_data as fd, (${sqlScopeCondition(sql, sessionSqlScope(s), "o")}) as own, ${placeNames(sql, "l")}, ${person(sql, "l.created_by")} as loaded_by
    from public.purchase_lane_loads l join public.sales_orders o on o.id = l.source_id and o.deleted_at is null
    where l.deleted_at is null and l.source_type in ('sales_booking', 'local_sales') and ${laneScopeSql(sql, s, "l")}
      and not exists (select 1 from public.sales_loading_records x where x.sales_order_id = o.id) and (${id ? sql`o.id = ${id}::uuid` : like(sql, sql`to_jsonb(l)::text`, q)})
    order by (l.lane_status = 'completed'), l.created_at desc, l.id limit ${TRACKING_LIMIT + 1}`;
  return rows.map((x: Rec): RawLoad => {
    const r = rec(x.r), local = r.source_type === "local_sales" || isLocalSalesFormData(rec(x.fd)), parts = { container: CONTAINER_LIKE.test(String(r.container_number ?? "")) ? first(r.container_number) : "", bl: first(r.bl_number), truck: first(r.truck_number) };
    return { ...blank(), ...parts, id: `salelane:${r.source_id}`, source: local ? "local_sale" : "sale", kind: "sale", orderId: String(r.source_id), no: first(r.purchase_ref_no), date: day(r.loading_date) || day(r.created_at), party: first(r.supplier_name), goods: first(r.goods_name), qty: num(r.loaded_quantity), unit: first(r.unit),
      gross: num(r.gross_weight), net: num(r.net_weight), way: wayFrom([parts.container ? "" : r.transport_mode], parts), driver: first(r.driver_name), mobile: first(r.driver_phone), from: first(r.origin_text), to: first(r.destination_text), loadedBy: first(x.loaded_by), country: first(x.country), branch: first(x.branch, x.country),
      links: x.own ? [{ key: "bill", href: `/dashboard/sales/sales-order/view?id=${r.source_id}` }] : [] };
  });
}

/** Goods sent from one warehouse to another, and to a branch in another country, when a truck carries them. */
async function readTransfers(sql: Sql, s: ErpSession, q: string, id?: string): Promise<RawLoad[]> {
  // who may see a warehouse transfer, and from when, is decided by the transfer journal; it is asked, not repeated here
  const journal = await listWarehouseTransferJournal(sql, s, { limit: TRACKING_LIMIT }), seen = journal.map((t) => t.id), scope = sessionSqlScope(s);
  const rows = await sql`
    select t.id::text as id, t.transfer_no, t.status, t.qty, t.transport as tr, t.created_at::text as created_at, t.completed_at::text as completed_at, t.local_purchase_id, pl.goods_name, pl.unit_name, p.supplier_name,
      (${sqlScopeCondition(sql, scope, "p")}) as own, coalesce(sw.warehouse_name, t.source_location_label) as store_from, dw.warehouse_name as store_to, ${placeNames(sql, "p")}, ${person(sql, "t.created_by")} as sent_by,
      (select c.name from public.countries c where c.id = t.dest_country_id) as to_country, coalesce(to_jsonb(p)->>'journal_serial_no', to_jsonb(p)->>'manual_bill_no', to_jsonb(p)->>'entry_serial') as bill
    from public.goods_transfers t join public.local_purchases p on p.id = t.local_purchase_id and p.deleted_at is null join public.purchase_lots pl on pl.id = t.lot_id
    left join public.warehouses sw on sw.id = t.source_warehouse_id left join public.warehouses dw on dw.id = t.dest_warehouse_id
    where t.status in ('confirmed', 'in_transit', 'received', 'completed') and t.transport->>'flow' is null
      and (t.id = any(${seen}::uuid[]) or (t.purpose = 'export_dgt_branch' and (${sqlScopeCondition(sql, scope, "p")} or ${sqlScopeCondition(sql, scope, "t", { prefix: "dest_" })})))
      and (t.status = 'in_transit' or coalesce(t.transport->>'vehicleNo', '') <> '') and ${id ? sql`t.id = ${id}::uuid` : sql`true`}
    order by (t.status in ('received', 'completed')), t.created_at desc, t.id limit ${TRACKING_LIMIT + 1}`;
  return rows.map((x: Rec): RawLoad => {
    const t = rec(x.tr), done = x.status === "received" || x.status === "completed", parts = { truck: first(t.vehicleNo), container: first(t.containerNo), bl: first(t.blNo) };
    return { ...blank(), ...parts, id: `transfer:${x.id}`, source: "transfer", kind: "transfer", no: first(x.transfer_no), loadingNo: x.own ? first(x.bill) : "", date: day(t.dispatchDate) || day(x.created_at), party: x.own ? first(x.supplier_name) : "", goods: first(x.goods_name), qty: num(x.qty), unit: first(x.unit_name),
      way: wayFrom([t.mode, t.transportMode], parts), driver: first(t.driverName), mobile: first(t.driverPhone), carrier: first(t.carrier, t.transportCompany), from: first(x.store_from), to: joined(x.store_to, x.to_country), departure: day(t.dispatchDate), eta: day(t.expectedArrival) || day(t.expectedDate),
      loadedBy: first(x.sent_by), left: x.status === "in_transit", finished: done, finishedOn: done ? first(t.receivedAt, x.completed_at) : "", finishedPlace: done ? first(x.store_to) : "", country: first(x.country), branch: first(x.branch, x.country), orderId: String(x.local_purchase_id),
      links: x.own ? [{ key: "loading", href: `/dashboard/purchase/local-purchase/${x.local_purchase_id}/goods-transfer` }, { key: "bill", href: `/dashboard/purchase/local-purchase/${x.local_purchase_id}` }] : [] };
  }).filter((r: RawLoad) => lineMatches(r, q));
}

type Shipment = { id: string; no: string; source: string; sourceId: string; containers: string[]; raw: RawLoad; events: ShipmentEvent[] };
/** Shipments of the shipping side that came from a business handover: the existing business view of tracking, with its own scope rules. */
async function readShipments(sql: Sql, s: ErpSession): Promise<Shipment[]> {
  const found = await shipmentTrackingService.searchTrackingList("", "business", s, TRACKING_LIMIT, 0), ids = (found?.rows ?? []).map((r) => r.id);
  if (!ids.length) return [];
  const more = await sql`
    select o.id::text as id, h.business_source_module, h.business_source_id::text as source_id, h.container_numbers, h.created_by_name, o.goods_name, o.goods_quantity, o.goods_unit, o.goods_gross_weight, o.goods_net_weight, o.updated_at::text as updated_at, ${placeNames(sql, "o")},
      (select coalesce(jsonb_agg(jsonb_build_object('code', e.event_code, 'name', e.event_name, 'place', e.location_name, 'at', e.event_time, 'note', e.remarks, 'by', ${person(sql, "e.created_by")}) order by e.event_time desc), '[]'::jsonb)
        from public.shipment_tracking_events e where e.order_id = o.id and e.deleted_at is null and e.status <> 'scheduled') as events
    from public.clearing_customer_orders o join lateral (select * from public.business_shipping_handovers h where h.shipping_request_id = o.id and h.deleted_at is null order by h.created_at limit 1) h on true where o.id = any(${ids}::uuid[])`;
  const by = new Map<string, Rec>(more.map((m: Rec) => [String(m.id), m]));
  return found!.rows.flatMap((r): Shipment[] => {
    const m = by.get(r.id); if (!m) return [];
    const events: ShipmentEvent[] = list(m.events).map(rec).map((e) => ({ code: String(e.code ?? ""), name: first(e.name), place: first(e.place), at: String(e.at ?? ""), by: first(e.by), note: first(e.note) }));
    const way = (r.transportMode.replace("by_", "") as RawLoad["way"]), done = r.currentStage === "completed", containers = [...list(m.container_numbers), r.containerNumber].map(key).filter(Boolean);
    return [{ id: r.id, no: r.orderNo, source: String(m.business_source_module), sourceId: String(m.source_id), containers, events, raw: {
      ...blank(), id: `shipment:${r.id}`, source: "shipment", kind: m.business_source_module === "sales_orders" ? "sale" : "purchase", orderId: String(m.source_id), no: first(r.businessReferenceNo, r.orderNo), loadingNo: r.orderNo, shipmentNo: r.orderNo, date: day(new Date(r.createdAt).toISOString()),
      party: first(r.customerName), goods: first(m.goods_name), qty: num(m.goods_quantity), unit: first(m.goods_unit), gross: num(m.goods_gross_weight), net: num(m.goods_net_weight), way, container: joined(...list(m.container_numbers)) || first(r.containerNumber), bl: way === "air" ? "" : first(r.blNumber), awb: first(r.airwayBillNo),
      vessel: first(r.vesselName), voyage: way === "sea" ? first(r.voyageNumber) : "", flight: first(r.flightNumber), rail: first(r.wagonNumber), truck: first(r.truckNumber), driver: first(r.truckDriverName), carrier: first(r.shippingLine), from: first(r.from), to: first(r.to), departure: iso(r.etd), eta: iso(r.eta), loadedBy: first(m.created_by_name),
      finished: done, finishedOn: done ? String(m.updated_at) : "", events, country: first(m.country), branch: first(m.branch, m.country), links: [{ key: "shipment", href: `/dashboard/purchase/shipment-tracking?id=${r.id}` }],
    } }];
  });
}
const iso = (v: unknown) => (v ? day(v instanceof Date ? v.toISOString() : v) : "");

/** The lane of each load: the last real position, and who has the load now. */
async function readLanes(sql: Sql, loads: RawLoad[]): Promise<Map<string, LaneFacts & { status: string; until: string }>> {
  const sourceOf = (r: RawLoad) => (r.id.startsWith("booking:") || r.id.startsWith("sale:") ? r.id.split(":")[1] : r.orderId), ids = [...new Set(loads.filter((r) => r.source !== "transfer" && r.source !== "shipment").map(sourceOf))];
  if (!ids.length) return new Map();
  const rows = await sql`
    select to_jsonb(l) as l, mv.to_status as step, mv.created_at::text as moved_at, mv.actor_name as moved_by, (select max(ev.created_at)::text from public.purchase_lane_events ev where ev.lane_load_id = l.id and ev.event_type = 'loaded') as until,
      coalesce(l.owner_agent_name, l.owner_user_name, case when l.owner_city_branch_id is distinct from l.city_branch_id or l.owner_country_branch_id is distinct from l.country_branch_id then coalesce(
        (select b.name from public.city_branches b where b.id = l.owner_city_branch_id), (select b.name from public.country_branches b where b.id = l.owner_country_branch_id)) end) as holder
    from public.purchase_lane_loads l left join lateral (select ev.to_status, ev.created_at, ev.actor_name from public.purchase_lane_events ev where ev.lane_load_id = l.id
      and ev.to_status is not null and ev.to_status not in ('assigned', 'transfer_pending') and ev.from_status is distinct from ev.to_status order by ev.created_at desc, ev.id desc limit 1) mv on true
    where l.deleted_at is null and l.source_id = any(${ids}::uuid[])`;
  return new Map(rows.map((x: Rec) => {
    const l = rec(x.l), paper = l.lane_status === "assigned" || l.lane_status === "transfer_pending", step = paper ? first(x.step, "loaded") : String(l.lane_status);
    return [String(l.source_id), { id: String(l.id), status: String(l.lane_status), step, at: x.step === step ? first(x.moved_at) : first(l.disposition_at, l.updated_at), by: x.step === step ? first(x.moved_by) : "", place: first(l.current_location), next: isModuleDestination(String(l.expected_location ?? "")) || isModuleDestination(String(l.transfer_destination ?? "")) ? "" : first(l.expected_location),
      leg: num(l.leg_no) || 1, holder: first(x.holder), waiting: l.lane_status === "transfer_pending", until: first(x.until, l.created_at) }];
  }));
}

/** Puts a handed-over shipment on the load it carries (same bill, same container; or the only load of the bill), so it is not shown twice. */
export function joinShipments(loads: RawLoad[], shipments: Shipment[]): RawLoad[] {
  const alone: RawLoad[] = [];
  for (const h of shipments) {
    const bill = loads.filter((r) => r.orderId === h.sourceId && r.kind === (h.source === "sales_orders" ? "sale" : "purchase")), same = bill.filter((r) => r.container && h.containers.some((c) => c.split(/[;|]/).includes(key(r.container)))), carried = same.length ? same : bill.length === 1 ? bill : [];
    if (!carried.length) { alone.push(h.raw); continue; }
    for (const r of carried) {
      r.shipmentNo = h.no; r.events = [...r.events, ...h.events]; r.links = [...r.links, ...h.raw.links];
      for (const k of ["vessel", "voyage", "bl", "flight", "awb", "carrier", "from", "to", "departure", "eta"] as const) r[k] ||= h.raw[k];
      r.way ??= h.raw.way;
    }
  }
  return [...loads, ...alone];
}

async function read(sql: Sql, session: ErpSession, f: { q: string; only?: { source: string; id: string } }): Promise<{ loads: RawLoad[]; cut: boolean }> {
  const who = trackingReaders(session), q = f.only ? null : key(f.q), id = f.only?.id, want = (...x: string[]) => !f.only || x.includes(f.only.source);
  const all = who.shipments && want("booking", "sale", "shipment") ? await readShipments(sql, who.shipments) : [], shipments = f.only?.source === "shipment" ? all.filter((h) => h.id === id) : all, orders = f.only && f.only.source !== "shipment" ? [] : shipments.map((h) => h.sourceId);
  const ask = (own: string): Ask => ({ q, orders, id: f.only?.source === own ? id : undefined });
  const sets = [
    who.buy && want("booking", "shipment") ? await readBookings(sql, who.buy, ask("booking")) : [],
    who.buy && want("local") ? await readLocal(sql, who.buy, q ?? "", id) : [],
    who.sales && want("sale", "shipment") ? await readSales(sql, who.sales, ask("sale")) : [],
    who.sales && want("salelane") ? await readSalesLanes(sql, who.sales, q ?? "", id) : [],
    who.purchases && want("transfer") ? await readTransfers(sql, who.purchases, f.q, id) : [],
  ];
  const cut = sets.some((x) => x.length > TRACKING_LIMIT) || shipments.length >= TRACKING_LIMIT, loads = sets.flat(), lanes = await readLanes(sql, loads);
  for (const r of loads) {
    const lane = r.source === "transfer" ? undefined : lanes.get(r.id.startsWith("booking:") || r.id.startsWith("sale:") ? r.id.split(":")[1] : r.orderId);
    if (!lane) continue;
    // a truck loaded after the bill went to the lane is not in the lane yet
    if (r.enteredAt && Date.parse(r.enteredAt) > Date.parse(lane.until)) continue;
    const { status, until: _u, ...facts } = lane;
    r.lane = facts;
    // a sale that arrived is closed by its received date, unless customs is still open on it
    if (status === "completed") { r.finishedOn = first(r.finishedOn, facts.at); r.finishedBy = first(r.finishedBy, facts.by); r.finished = true; }
    else if (r.kind === "sale" && r.finished && ["customs_pending", "under_clearance", "customs_cleared", "final_disposition_pending"].includes(facts.step)) r.finished = false;
    r.links = [...r.links, { key: "lane", href: `/dashboard/purchase/purchase-transit-lane?focus=${facts.id}&source=${r.source === "booking" ? "purchase_booking" : r.source === "local" ? "local_purchase" : r.source === "local_sale" ? "local_sales" : "sales_booking"}` }];
  }
  return { loads: joinShipments(loads, shipments), cut };
}

const today = () => new Date().toISOString().slice(0, 10);

export async function listBusinessTracking(session: ErpSession, f: TrackingFilter = {}): Promise<{ rows: TrackLine[]; cut: boolean }> {
  return (await withLocalPg(async (sql: Sql) => {
    const q = f.q?.trim() ?? "", { loads, cut } = await read(sql, session, { q }), now = today();
    return { rows: loads.filter((r) => lineMatches(r, q)).map((r) => buildLine(r, now)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), cut };
  })) ?? { rows: [], cut: false };
}

const LINE = /^(booking|local|sale|salelane|transfer|shipment):([0-9a-f-]{36})(?::(.+))?$/i;
/** One load with its messages: who wrote what, and when. Null = not there, or not for this login (both look the same). */
export async function readBusinessTracking(session: ErpSession, f: { line?: string; laneId?: string }): Promise<TrackingDetail | null> {
  const out = await withLocalPg(async (sql: Sql) => {
    let ask = f.line ?? "";
    if (!ask && f.laneId) {
      const [l] = await sql`select l.source_type, l.source_id::text as id, (select 1 from public.sales_loading_records x where x.id = l.source_id) as record from public.purchase_lane_loads l where l.id = ${f.laneId}::uuid and l.deleted_at is null and ${laneScopeSql(sql, session, "l")}`;
      if (!l) return null;
      ask = `${l.source_type === "purchase_booking" ? "booking" : l.source_type === "local_purchase" ? "local" : l.record ? "sale" : "salelane"}:${l.id}`;
    }
    const m = LINE.exec(ask); if (!m) return null;
    const { loads } = await read(sql, session, { q: "", only: { source: m[1].toLowerCase(), id: m[2] } }), exact = m[1].toLowerCase() === "local" && !m[3] ? `${ask}:` : "", raw = loads.find((r) => (exact ? r.id.startsWith(exact) : r.id === ask));
    if (!raw) return null;
    const messages: TrackMessage[] = raw.events.map((e) => ({ type: e.code, at: e.at, by: e.by, from: "", to: "", place: e.place, note: e.note }));
    if (raw.source !== "shipment") messages.push({ type: "loaded_entry", at: raw.date, by: raw.loadedBy, from: "", to: "", place: raw.from, note: "" });
    if (raw.finished && raw.finishedOn && !raw.lane) messages.push({ type: "received", at: raw.finishedOn, by: raw.finishedBy, from: "", to: "", place: raw.finishedPlace, note: "" });
    if (raw.lane) for (const e of await sql`select event_type, from_status, to_status, detail, actor_name, created_at::text as at from public.purchase_lane_events where lane_load_id = ${raw.lane.id}::uuid
      and event_type in ('loaded', 'status_changed', 'transferred', 'accepted', 'returned_to_journal', 'disposition', 'consignment_transfer') order by created_at desc limit 200`) {
      const d = rec(e.detail); messages.push({ type: `lane_${e.event_type}`, at: String(e.at), by: first(e.actor_name), from: first(e.from_status), to: first(e.to_status), place: first(d.nextDestination, d.expectedLocation), note: first(d.note) });
    }
    if (raw.source === "transfer") for (const e of await sql`select v.movement_type, v.notes, v.created_at::text as at, ${person(sql, "v.created_by")} as by_name, w.warehouse_name from public.lot_movements v left join public.warehouses w on w.id = v.to_warehouse_id where v.transfer_id = ${m[2]}::uuid order by v.created_at desc limit 50`)
      messages.push({ type: "store_move", at: String(e.at), by: first(e.by_name), from: "", to: "", place: first(e.warehouse_name), note: first(e.notes) });
    return { line: buildLine(raw, today()), messages: messages.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)), laneId: raw.lane?.id ?? "" };
  });
  if (!out) return null;
  const { laneId, ...detail } = out, writer = laneId ? allowed(session, (s) => authorizeLogistics(s, { action: "update" })) : null;
  // the lane itself says who is responsible for a load; its own route checks it again when the step is saved
  const lane = writer ? await getLaneLoad(writer, laneId) : null;
  return { ...detail, lane: lane?.canAct ? { id: laneId, next: allowedNextStatuses(lane.load.lane_status as LaneStatus) } : null };
}
