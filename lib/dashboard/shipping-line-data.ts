/* eslint-disable @typescript-eslint/no-explicit-any -- raw postgres rows */
import { withLocalPg } from "@/lib/db/local-postgres";

/**
 * Shipping Line dashboard figures — READ ONLY, live records (owner design 28 Dec 2026, blocks: DASHBOARD_CATALOGUE.shipping_line).
 *
 * One shipment = one movement that can be tracked:
 *   - a leg of a Shipping & Clearing customer order   (clearing_customer_order_legs + clearing_customer_orders)
 *   - a stand-alone BL entry                           (shipping_bl_records without an order / leg)
 *   - a purchase loading (own goods)                   (purchase_loading_records; goods from purchase_lane_loads / purchase_order_items)
 * State of each shipment: booked → in_transit → at_port → customs → arrived (see SHIPMENTS_SQL). Delayed = still moving and the ETA has passed.
 * Customs & clearing: legs whose customs status is pending / submitted (duty = duty_amount of those legs, per currency).
 * Unpaid carrier / agent bills: clearing_payment_bills with a remaining balance. Customer orders by stage: clearing_customer_orders.
 * Scope: all countries (Super Admin) · one country · one branch (city or main branch). A figure with no source stays 0 / empty.
 */

export type ShipState = "booked" | "in_transit" | "at_port" | "customs" | "arrived";
export type ShipMode = "sea" | "road" | "rail" | "air" | "other";
export type ShippingScopeLevel = "all" | "country" | "branch";

export type ShippingLineScope = {
  level: ShippingScopeLevel;
  countryId: string | null;
  cityBranchId: string | null;
  countryBranchId: string | null;
};

export type ShippingLineDashboardData = {
  error: string | null;
  scope: { level: ShippingScopeLevel; name: string; code: string | null; currency: string | null; countryId: string | null; branchId: string | null; branchType: "city" | "country" | null };
  counts: { moving: number; arrivingWeek: number; inTransit: number; atPort: number; customs: number; arrivedMonth: number; delayed: number; booked: number };
  shipments: Array<{
    id: string; src: "order" | "bl" | "loading"; linkId: string; unit: string; ref: string | null; goods: string | null;
    origin: string | null; dest: string | null; mode: ShipMode; state: ShipState; eta: string | null; late: boolean;
  }>;
  modes: Array<{ mode: ShipMode; n: number }>;
  routes: Array<{ route: string; n: number }>;
  customs: { waiting: number; duty: Array<{ currency: string; amount: number }>; clearedToday: number; docsMissing: number };
  orders: { total: number; newOrders: number; loading: number; onTheWay: number; customs: number; delivered: number };
  bills: { count: number; totals: Array<{ currency: string; amount: number }>; items: Array<{ name: string; currency: string; amount: number; n: number }> };
  hubs: Array<{ id: string; name: string; code: string | null; branches: number | null; inTransit: number; atPort: number; customs: number; arrivedMonth: number; delayed: number }>;
};

export const EMPTY_SHIPPING_LINE_DATA: ShippingLineDashboardData = {
  error: null,
  scope: { level: "all", name: "", code: null, currency: null, countryId: null, branchId: null, branchType: null },
  counts: { moving: 0, arrivingWeek: 0, inTransit: 0, atPort: 0, customs: 0, arrivedMonth: 0, delayed: 0, booked: 0 },
  shipments: [],
  modes: [],
  routes: [],
  customs: { waiting: 0, duty: [], clearedToday: 0, docsMissing: 0 },
  orders: { total: 0, newOrders: 0, loading: 0, onTheWay: 0, customs: 0, delivered: 0 },
  bills: { count: 0, totals: [], items: [] },
  hubs: []
};

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (v == null ? null : String(v).trim() || null);
const day = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

export function normaliseMode(raw: unknown): ShipMode {
  const v = String(raw ?? "").toLowerCase();
  if (/sea|ship|vessel|container/.test(v)) return "sea";
  if (/rail|train|wagon/.test(v)) return "rail";
  if (/air|flight/.test(v)) return "air";
  if (/road|truck|lorry/.test(v)) return "road";
  return "other";
}

const MOVING: ShipState[] = ["in_transit", "at_port", "customs"];

/** Rank for the live table: delayed first, then soonest ETA, then the rest still moving, then recently arrived. */
export function shipmentSortKey(x: { state: ShipState; late: boolean; eta: string | null }): string {
  const moving = MOVING.includes(x.state);
  const group = moving ? (x.late ? "0" : x.eta ? "1" : "2") : x.state === "booked" ? "4" : "3";
  return `${group}${x.eta ?? "9999-99-99"}`;
}

export async function loadShippingLineDashboard(scope: ShippingLineScope): Promise<ShippingLineDashboardData> {
  try {
    const out = await withLocalPg(async (sql) => {
      const q = async <T = any>(p: Promise<unknown>, fallback: T[] = []): Promise<T[]> => {
        try {
          return (await p) as T[];
        } catch {
          return fallback;
        }
      };
      const cId = scope.level === "country" ? scope.countryId : null;
      const cbId = scope.level === "branch" ? scope.cityBranchId : null;
      const mbId = scope.level === "branch" && !scope.cityBranchId ? scope.countryBranchId : null;
      const none = scope.level !== "all" && !cId && !cbId && !mbId;

      // --- scope name -----------------------------------------------------------------------------------------------
      let name = "", code: string | null = null, currency: string | null = null;
      if (cId) {
        const [r] = await q(sql`select name, upper(iso2) code, currency_code from countries where id = ${cId}::uuid limit 1`);
        name = str(r?.name) ?? ""; code = str(r?.code); currency = str(r?.currency_code);
      } else if (cbId) {
        const [r] = await q(sql`select coalesce(nullif(name, ''), city_name) name, code, local_currency from city_branches where id = ${cbId}::uuid limit 1`);
        name = str(r?.name) ?? ""; code = str(r?.code); currency = str(r?.local_currency);
      } else if (mbId) {
        const [r] = await q(sql`select name, code, local_currency from country_branches where id = ${mbId}::uuid limit 1`);
        name = str(r?.name) ?? ""; code = str(r?.code); currency = str(r?.local_currency);
      }
      if (none) return { ...EMPTY_SHIPPING_LINE_DATA, scope: { level: scope.level, name, code, currency, countryId: null, branchId: null, branchType: null } };

      // --- every shipment in scope (open ones + arrived in the last 120 days) ------------------------------------------
      const rows = await q(sql`
        with s as (
          select 'order'::text src, l.id::text id, o.id::text link_id,
            coalesce(nullif(trim(l.container_number), ''), nullif(trim(l.truck_number), ''), nullif(trim(l.airway_bill_no), ''), nullif(trim(l.wagon_number), ''),
                     nullif(trim(l.rail_container_number), ''), nullif(trim(l.bl_number), ''), nullif(trim(o.truck_number), ''), o.order_no) unit,
            o.order_no ref, nullif(trim(o.goods_name), '') goods,
            coalesce(nullif(trim(l.from_location_text), ''), nullif(trim(l.port_of_loading), ''), nullif(trim(l.from_country_name), ''), nullif(trim(o.loading_place), ''), o.loading_port_name) origin,
            coalesce(nullif(trim(l.to_location_text), ''), nullif(trim(l.port_of_discharge), ''), nullif(trim(l.to_country_name), ''), nullif(trim(o.receiving_place), ''), o.destination_port_name) dest,
            coalesce(l.transport_mode, o.transport_mode, '') mode_raw,
            case when o.status = 'completed' or o.current_stage = 'completed' or l.status = 'completed' or l.stage = 'completed' then 'arrived'
                 when l.customs_status in ('pending', 'submitted') then 'customs'
                 when l.status = 'in_transit' and l.actual_arrival is not null then 'at_port'
                 when l.status = 'in_transit' or l.actual_departure is not null then 'in_transit'
                 else 'booked' end state,
            coalesce(l.eta, l.planned_arrival)::date eta,
            coalesce(l.actual_arrival, case when o.status = 'completed' or o.current_stage = 'completed' or l.status = 'completed' or l.stage = 'completed' then l.updated_at end) arrived_at,
            l.created_at, o.country_id, o.country_branch_id, o.city_branch_id
          from clearing_customer_order_legs l join clearing_customer_orders o on o.id = l.order_id
          where l.deleted_at is null and o.deleted_at is null and coalesce(o.status, '') not in ('draft', 'cancelled', 'rejected')
          union all
          select 'bl', b.id::text, b.id::text, coalesce(nullif(trim(b.container_number), ''), b.bl_number), b.bl_number, null::text,
            nullif(trim(b.loading_port), ''), nullif(trim(b.discharge_port), ''), 'sea',
            case when lower(coalesce(b.shipment_status, '')) in ('arrived', 'delivered', 'completed', 'cleared') then 'arrived'
                 when lower(coalesce(b.shipment_status, '')) like '%custom%' then 'customs'
                 when lower(coalesce(b.shipment_status, '')) like '%port%' then 'at_port'
                 when lower(coalesce(b.shipment_status, '')) in ('in_transit', 'sailed', 'transit', 'shipped', 'loaded') then 'in_transit'
                 else 'booked' end,
            b.eta, case when lower(coalesce(b.shipment_status, '')) in ('arrived', 'delivered', 'completed', 'cleared') then b.updated_at end,
            b.created_at, b.country_id, b.country_branch_id, b.city_branch_id
          from shipping_bl_records b
          where b.deleted_at is null and b.order_id is null and b.leg_id is null
          union all
          select 'loading', p.id::text, coalesce(ln.id::text, ''), coalesce(nullif(trim(p.container_number), ''), nullif(trim(p.vehicle_no), ''), nullif(trim(p.bl_number), ''), p.loading_record_no),
            p.loading_record_no, coalesce(ln.goods_name, it.goods_name),
            coalesce(nullif(trim(p.origin_text), ''), nullif(trim(p.loading_location), '')), coalesce(nullif(trim(p.destination_text), ''), nullif(trim(p.receiving_location), '')),
            coalesce(p.transport_mode, ln.transport_mode, ''),
            case when p.loading_status = 'received' or p.received_at is not null then 'arrived'
                 when p.customs_status is not null and lower(p.customs_status) not in ('cleared', 'not_applicable', 'n/a', '') then 'customs'
                 when p.actual_arrival_date is not null then 'at_port'
                 when p.loading_status = 'loaded' then 'in_transit'
                 else 'booked' end,
            p.expected_arrival_date,
            case when p.loading_status = 'received' or p.received_at is not null then coalesce(p.received_at, p.actual_arrival_date::timestamptz, p.updated_at) end,
            p.created_at, p.country_id, p.country_branch_id, p.city_branch_id
          from purchase_loading_records p
          left join lateral (select x.id, nullif(trim(x.goods_name), '') goods_name, x.transport_mode from purchase_lane_loads x
                             where x.source_id = p.id and x.deleted_at is null order by x.leg_no nulls last, x.created_at limit 1) ln on true
          left join lateral (select i.goods_name from purchase_order_items i
                             where i.purchase_order_id = p.purchase_order_id and nullif(trim(i.goods_name), '') is not null limit 1) it on true
          where p.deleted_at is null
        )
        select s.*, (s.state in ('in_transit', 'at_port', 'customs') and s.eta is not null and s.eta < current_date) late,
               (s.eta is not null and s.eta >= current_date and s.eta < current_date + 7) week,
               (s.arrived_at >= date_trunc('month', now())) arrived_month,
               to_char(s.eta, 'YYYY-MM-DD') eta_text
        from s
        where (s.state <> 'arrived' or coalesce(s.arrived_at, s.created_at) >= now() - interval '120 days')
          and (${cId}::uuid is null or s.country_id = ${cId}::uuid)
          and (${cbId}::uuid is null or s.city_branch_id = ${cbId}::uuid)
          and (${mbId}::uuid is null or s.country_branch_id = ${mbId}::uuid)
        limit 20000
      `);

      // --- customs & clearing (legs) ------------------------------------------------------------------------------------
      const legScope = sql`
        and (${cId}::uuid is null or o.country_id = ${cId}::uuid)
        and (${cbId}::uuid is null or o.city_branch_id = ${cbId}::uuid)
        and (${mbId}::uuid is null or o.country_branch_id = ${mbId}::uuid)`;
      const duty = await q(sql`
        select upper(coalesce(nullif(trim(l.duty_currency), ''), '—')) currency, coalesce(sum(l.duty_amount), 0)::float8 amount
        from clearing_customer_order_legs l join clearing_customer_orders o on o.id = l.order_id
        where l.deleted_at is null and o.deleted_at is null and l.customs_status in ('pending', 'submitted') and coalesce(l.duty_amount, 0) > 0
          and coalesce(o.status, '') not in ('draft', 'cancelled', 'rejected', 'completed') ${legScope}
        group by 1 order by 2 desc
      `);
      const [cus] = await q(sql`
        select
          (select count(*) from clearing_customer_order_legs l join clearing_customer_orders o on o.id = l.order_id
            where l.deleted_at is null and o.deleted_at is null and l.customs_clearance_date >= current_date and l.customs_clearance_date < current_date + 1 ${legScope})::int
          + (select count(*) from purchase_loading_records p where p.deleted_at is null and p.customs_cleared_at >= current_date and p.customs_cleared_at < current_date + 1
              and (${cId}::uuid is null or p.country_id = ${cId}::uuid) and (${cbId}::uuid is null or p.city_branch_id = ${cbId}::uuid)
              and (${mbId}::uuid is null or p.country_branch_id = ${mbId}::uuid))::int cleared_today,
          (select count(*) from clearing_customer_order_legs l join clearing_customer_orders o on o.id = l.order_id
            where l.deleted_at is null and o.deleted_at is null and l.customs_status in ('pending', 'submitted')
              and coalesce(o.status, '') not in ('draft', 'cancelled', 'rejected', 'completed')
              and (l.documents is null or jsonb_typeof(l.documents) <> 'array' or jsonb_array_length(l.documents) = 0)
              and nullif(trim(coalesce(l.bill_of_entry_no, '')), '') is null and nullif(trim(coalesce(l.declaration_reference, '')), '') is null ${legScope})::int docs_missing
      `, [{ cleared_today: 0, docs_missing: 0 }]);

      // --- customer orders by stage -----------------------------------------------------------------------------------
      const [ord] = await q(sql`
        with o as (
          select o.*,
            exists (select 1 from clearing_customer_order_legs l where l.order_id = o.id and l.deleted_at is null and l.customs_status in ('pending', 'submitted')) has_customs,
            exists (select 1 from clearing_customer_order_legs l where l.order_id = o.id and l.deleted_at is null and (l.status = 'in_transit' or l.actual_departure is not null)) has_moving
          from clearing_customer_orders o
          where o.deleted_at is null and coalesce(o.status, '') not in ('draft', 'cancelled', 'rejected') ${legScope}
        ), k as (
          select case when status = 'completed' or current_stage = 'completed' then 'delivered'
                      when has_customs then 'customs'
                      when has_moving or current_stage in ('shipment_bl', 'in_transit', 'dispatch') then 'on_the_way'
                      when current_stage in ('truck_assignment', 'goods_verification', 'loading') or status in ('truck_confirmed', 'loading') then 'loading'
                      else 'new' end stage
          from o
        )
        select count(*)::int total,
          count(*) filter (where stage = 'new')::int new_orders, count(*) filter (where stage = 'loading')::int loading,
          count(*) filter (where stage = 'on_the_way')::int on_the_way, count(*) filter (where stage = 'customs')::int customs,
          count(*) filter (where stage = 'delivered')::int delivered
        from k
      `);

      // --- unpaid transport & clearing bills (carriers / agents) -------------------------------------------------------
      const bills = await q(sql`
        select coalesce(nullif(trim(b.agent_name), ''), nullif(trim(b.port_name), ''), b.bill_no, '—') name,
               upper(coalesce(nullif(trim(b.currency_code), ''), '—')) currency,
               coalesce(sum(greatest(coalesce(b.total_amount, 0) - coalesce(b.paid_amount, 0), coalesce(b.remaining_balance, 0), 0)), 0)::float8 amount,
               count(*)::int n
        from clearing_payment_bills b
        where b.deleted_at is null and coalesce(b.is_active, true)
          and lower(coalesce(b.payment_status, '')) not in ('paid', 'cancelled') and lower(coalesce(b.status, '')) not in ('cancelled', 'void', 'rejected')
          and greatest(coalesce(b.total_amount, 0) - coalesce(b.paid_amount, 0), coalesce(b.remaining_balance, 0), 0) > 0
          and (${cId}::uuid is null or b.country_id = ${cId}::uuid)
          and (${cbId}::uuid is null or b.city_branch_id = ${cbId}::uuid)
          and (${mbId}::uuid is null or b.country_branch_id = ${mbId}::uuid)
        group by 1, 2 order by 3 desc
      `);

      // --- hubs: countries (all) · city branches (country) · the branch itself (branch) --------------------------------
      const hubs =
        scope.level === "all"
          ? await q(sql`
              select c.id::text id, c.name, upper(c.iso2) code,
                     (select count(*) from city_branches b where b.country_id = c.id and b.deleted_at is null)::int branches
              from countries c where c.deleted_at is null order by c.name`)
          : scope.level === "country"
            ? await q(sql`
                select b.id::text id, coalesce(nullif(b.name, ''), b.city_name) name, b.code, null::int branches
                from city_branches b where b.deleted_at is null and b.country_id = ${cId}::uuid order by 2`)
            : [{ id: cbId ?? mbId, name, code, branches: null }];

      return { name, code, currency, rows, duty, cus, ord, bills, hubs };
    });
    if (!out) return { ...EMPTY_SHIPPING_LINE_DATA, error: "Database not available." };
    if ("counts" in out) return out as ShippingLineDashboardData;

    const { rows, duty, cus, ord, bills, hubs } = out as any;
    const counts = { ...EMPTY_SHIPPING_LINE_DATA.counts };
    const modeCount = new Map<ShipMode, number>();
    const routeCount = new Map<string, number>();
    const hubKey = scope.level === "all" ? "country_id" : scope.level === "country" ? "city_branch_id" : null;
    const hubStats = new Map<string, { inTransit: number; atPort: number; customs: number; arrivedMonth: number; delayed: number }>();
    const list: ShippingLineDashboardData["shipments"] = [];

    for (const r of rows as any[]) {
      const state = String(r.state) as ShipState;
      const moving = MOVING.includes(state);
      const late = Boolean(r.late), arrivedMonth = state === "arrived" && Boolean(r.arrived_month);
      if (state === "in_transit") counts.inTransit++;
      else if (state === "at_port") counts.atPort++;
      else if (state === "customs") counts.customs++;
      else if (state === "booked") counts.booked++;
      if (moving) counts.moving++;
      if (moving && r.week) counts.arrivingWeek++;
      if (late) counts.delayed++;
      if (arrivedMonth) counts.arrivedMonth++;

      const mode = normaliseMode(r.mode_raw);
      const origin = str(r.origin), dest = str(r.dest);
      // "this month" view of the network: what is moving now + what arrived this month
      if (moving || arrivedMonth) {
        modeCount.set(mode, (modeCount.get(mode) ?? 0) + 1);
        if (origin || dest) {
          const route = `${origin ?? "—"} → ${dest ?? "—"}`;
          routeCount.set(route, (routeCount.get(route) ?? 0) + 1);
        }
        list.push({
          id: `${r.src}:${r.id}`, src: r.src, linkId: String(r.link_id ?? ""), unit: str(r.unit) ?? "—", ref: str(r.ref), goods: str(r.goods),
          origin, dest, mode, state, eta: day(r.eta_text), late
        });
      }
      const hk = hubKey ? str(r[hubKey]) : str(r.city_branch_id ?? r.country_branch_id) ?? "self";
      if (hk) {
        const h = hubStats.get(hubKey ? hk : "self") ?? { inTransit: 0, atPort: 0, customs: 0, arrivedMonth: 0, delayed: 0 };
        if (state === "in_transit") h.inTransit++;
        else if (state === "at_port") h.atPort++;
        else if (state === "customs") h.customs++;
        if (arrivedMonth) h.arrivedMonth++;
        if (late) h.delayed++;
        hubStats.set(hubKey ? hk : "self", h);
      }
    }

    list.sort((a, b) => shipmentSortKey(a).localeCompare(shipmentSortKey(b)));
    const modeOrder: ShipMode[] = ["sea", "road", "rail", "air", "other"];
    const totals = new Map<string, number>();
    for (const b of bills as any[]) totals.set(String(b.currency), (totals.get(String(b.currency)) ?? 0) + num(b.amount));

    const hubRows = (hubs as any[]).map((h) => {
      const st = hubStats.get(hubKey ? String(h.id) : "self") ?? { inTransit: 0, atPort: 0, customs: 0, arrivedMonth: 0, delayed: 0 };
      return { id: String(h.id ?? ""), name: str(h.name) ?? "—", code: str(h.code), branches: h.branches == null ? null : num(h.branches), ...st };
    });
    hubRows.sort((a, b) => b.inTransit + b.atPort + b.customs + b.arrivedMonth - (a.inTransit + a.atPort + a.customs + a.arrivedMonth) || a.name.localeCompare(b.name));

    const o = ord ?? {};
    return {
      error: null,
      scope: {
        level: scope.level, name: out.name, code: out.code, currency: out.currency,
        countryId: cIdOf(scope), branchId: scope.level === "branch" ? scope.cityBranchId ?? scope.countryBranchId : null,
        branchType: scope.level === "branch" ? (scope.cityBranchId ? "city" : "country") : null
      },
      counts,
      shipments: list.slice(0, 12),
      modes: modeOrder.map((m) => ({ mode: m, n: modeCount.get(m) ?? 0 })).filter((m) => m.n > 0),
      routes: [...routeCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([route, n]) => ({ route, n })),
      customs: {
        waiting: counts.customs,
        duty: (duty as any[]).map((d) => ({ currency: String(d.currency), amount: num(d.amount) })),
        clearedToday: num(cus?.cleared_today),
        docsMissing: num(cus?.docs_missing)
      },
      orders: { total: num(o.total), newOrders: num(o.new_orders), loading: num(o.loading), onTheWay: num(o.on_the_way), customs: num(o.customs), delivered: num(o.delivered) },
      bills: {
        count: (bills as any[]).reduce((s, b) => s + num(b.n), 0),
        totals: [...totals.entries()].map(([currency, amount]) => ({ currency, amount })),
        items: (bills as any[]).slice(0, 6).map((b) => ({ name: String(b.name), currency: String(b.currency), amount: num(b.amount), n: num(b.n) }))
      },
      hubs: hubRows
    };
  } catch (error) {
    return { ...EMPTY_SHIPPING_LINE_DATA, error: error instanceof Error ? error.message : "Unable to load the live database." };
  }
}

function cIdOf(scope: ShippingLineScope): string | null {
  return scope.level === "country" ? scope.countryId : null;
}
