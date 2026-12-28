"use client";

/**
 * Shipping Line dashboard — owner-approved design (28 Dec 2026). Blocks, order, width and visibility come from
 * Settings → Dashboard Shipping Line Setting (engine: lib/dashboard/layout.ts, catalogue `shipping_line`). Every figure is from the
 * live records (lib/dashboard/shipping-line-data.ts); a figure with no source shows 0 / "—".
 * One view for the three scopes: all countries (/dashboard/super-admin/shipping-line), one country (/dashboard/country/shipping-line),
 * one branch (/dashboard/city/shipping-line).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Building2, Settings2, Ship, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoSelect, demoWhiteBtn } from "@/components/design/demo-kit";
import { PagePrintMenu } from "@/components/layout/page-print-menu";
import {
  DashboardGrid, DashboardRoot, DashCard, DashRow, Donut, KpiCards, Pipeline, QuickLinks, StatusPill, n0, type WidgetRenderers
} from "@/components/dashboard/dashboard-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { DASHBOARD_ROLE_META, DASHBOARD_ROLES, type DashboardLayoutConfig, type DashboardRole } from "@/lib/dashboard/layout";
import { useDashboardLayout } from "@/lib/dashboard/use-dashboard-layout";
import type { ShipMode, ShipState, ShippingLineDashboardData } from "@/lib/dashboard/shipping-line-data";

const pad = (n: number) => String(n).padStart(2, "0");
const money = (v: number) => Math.round(v).toLocaleString("en-US");

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const STATE_TONE: Record<ShipState, string> = { booked: "grey", in_transit: "blue", at_port: "amber", customs: "orange", arrived: "green" };

export function ShippingLineDashboardView({
  data, layout, isSuperAdmin, showBusinessLink = true
}: { data: ShippingLineDashboardData; layout: DashboardLayoutConfig; isSuperAdmin: boolean; showBusinessLink?: boolean }) {
  const s = useErpScreen("sldash");
  const router = useRouter();
  const { config } = useDashboardLayout("shipping_line", layout);
  const now = useClock();
  const months = MONTHS_SHORT[s.lang] ?? MONTHS_SHORT.en;
  const meta = DASHBOARD_ROLE_META.shipping_line;
  const g = s.tGlobal;
  const sc = data.scope, c = data.counts;

  const dateText = now ? `${pad(now.getDate())} ${months[now.getMonth()]} ${now.getFullYear()}` : "";
  const timeText = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const etaText = (d: string | null) => {
    if (!d) return "—";
    const [y, m, dd] = d.split("-").map(Number);
    return `${pad(dd)} ${months[(m || 1) - 1] ?? ""}${now && y !== now.getFullYear() ? ` ${y}` : ""}`;
  };

  const stateLabel = (st: ShipState) =>
    ({
      booked: s.t("st_booked", "Booked"),
      in_transit: s.t("st_in_transit", "In transit"),
      at_port: s.t("st_at_port", "At port"),
      customs: s.t("st_customs", "Customs"),
      arrived: s.t("st_arrived", "Arrived")
    })[st];
  const modeLabel = (m: ShipMode) =>
    ({
      sea: s.t("m_sea", "Sea"),
      road: s.t("m_road", "Road"),
      rail: s.t("m_rail", "Rail"),
      air: s.t("m_air", "Air"),
      other: s.t("m_other", "Not set")
    })[m];

  const scopeName =
    sc.level === "all" ? g(meta.scopeKey, meta.scope) : [sc.name || "—", sc.code].filter(Boolean).join(" · ");
  const heroTag =
    sc.level === "all"
      ? s.t("hero_tag", "Containers, vessels, trucks and customs — every country")
      : sc.level === "country"
        ? s.t("hero_tag_country", "Containers, vessels, trucks and customs — this country")
        : s.t("hero_tag_branch", "Containers, vessels, trucks and customs — this branch");

  const trackHref = (x: ShippingLineDashboardData["shipments"][number]) =>
    x.src === "loading"
      ? x.linkId ? `/dashboard/purchase/shipment-tracking?purchaseLaneId=${encodeURIComponent(x.linkId)}` : "/dashboard/purchase/shipment-tracking"
      : `/dashboard/shipping-line/tracking?id=${encodeURIComponent(x.linkId)}`;
  const hubHref = (id: string) =>
    sc.level === "all" ? `/dashboard/country/shipping-line?countryId=${id}` : sc.level === "country" && isSuperAdmin ? `/dashboard/city/shipping-line?branchId=${id}&type=city` : null;
  const go = (href: string) => router.push(href as Route);

  const businessHref =
    sc.level === "all"
      ? "/dashboard/super-admin"
      : sc.level === "country"
        ? `/dashboard/country${sc.countryId ? `?countryId=${sc.countryId}` : ""}`
        : `/dashboard/city${sc.branchId ? `?branchId=${sc.branchId}` : ""}`;

  const R: WidgetRenderers = {
    hero: (size) => (
      <section className={`dk-hero dk-w${size}`} key="hero" data-testid="sldash-hero">
        <div>
          <h2>{sc.level === "all" ? g(meta.labelKey, meta.label) : sc.name || g(meta.labelKey, meta.label)}</h2>
          <p>{heroTag}</p>
          <span className="dk-chip"><i />{s.t("live", "Live")} · {dateText} · <span>{timeText}</span></span>
        </div>
        <div className="dk-hb">
          <div><small>{s.t("h_moving", "Containers moving")}</small><b>{n0(c.moving)}</b></div>
          <div><small>{s.t("h_week", "Arriving this week")}</small><b>{n0(c.arrivingWeek)}</b></div>
          <div><small>{s.t("h_customs", "In customs")}</small><b>{n0(c.customs)}</b></div>
          <div><small>{s.t("h_delayed", "Delayed")}</small><b>{n0(c.delayed)}</b></div>
        </div>
      </section>
    ),
    skpi: (size) => (
      <DashCard size={size} title={s.t("skpi_title", "Shipment indicators")} sub={s.t("live_records", "Live records")} testId="sldash-skpi">
        <KpiCards
          items={[
            { value: n0(c.inTransit), label: s.t("st_in_transit", "In transit"), note: s.t("k_transit_note", "by sea, road, rail, air"), color: "#2563eb", href: "/dashboard/shipping-line/tracking?status=in_transit" },
            { value: n0(c.atPort), label: s.t("st_at_port", "At port"), note: s.t("k_port_note", "waiting discharge"), color: "#d97706", href: "/dashboard/shipping-line/tracking?status=at_port" },
            { value: n0(c.customs), label: s.t("h_customs", "In customs"), note: s.t("k_customs_note", "clearance pending"), color: "#ea580c", href: "/dashboard/shipping-line/tracking?status=customs" },
            { value: n0(c.arrivedMonth), label: s.t("st_arrived", "Arrived"), note: s.t("this_month", "this month"), color: "#16a34a", href: "/dashboard/shipping-line/tracking?status=completed" },
            { value: n0(c.delayed), label: s.t("h_delayed", "Delayed"), note: s.t("k_delayed_note", "past ETA"), color: "#dc2626", href: "/dashboard/shipping-line/tracking?status=in_transit" }
          ]}
        />
        {c.booked ? <p className="dk-note">{s.t("booked_note", "{n} more booked, not moving yet").replace("{n}", n0(c.booked))}</p> : null}
      </DashCard>
    ),
    ship: (size) => (
      <DashCard size={size} title={s.t("ship_title", "Live shipments")} sub={s.t("ship_sub", "click a row for the full route")} testId="sldash-ship">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{s.t("col_unit", "Container / truck")}</th>
                <th>{s.t("col_goods", "Goods")}</th>
                <th>{s.t("col_route", "Route")}</th>
                <th>{s.t("col_mode", "Mode")}</th>
                <th>{s.t("col_status", "Status")}</th>
                <th>{s.t("col_eta", "ETA")}</th>
              </tr>
            </thead>
            <tbody>
              {data.shipments.length === 0 ? (
                <tr><td colSpan={6} className="dk-empty">{s.t("ship_none", "Nothing is moving right now.")}</td></tr>
              ) : (
                data.shipments.map((x) => (
                  <tr key={x.id} data-go tabIndex={0} onClick={() => go(trackHref(x))} onKeyDown={(e) => { if (e.key === "Enter") go(trackHref(x)); }}>
                    <td><b dir="ltr">{x.unit}</b>{x.ref && x.ref !== x.unit ? <><br /><small className="dk-note" dir="ltr">{x.ref}</small></> : null}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 120 }}>{x.goods || "—"}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 160 }}>{x.origin || "—"} <span aria-hidden className="rtl:rotate-180 inline-block">→</span> {x.dest || "—"}</td>
                    <td>{modeLabel(x.mode)}</td>
                    <td>
                      <StatusPill tone={STATE_TONE[x.state]}>{stateLabel(x.state)}</StatusPill>
                      {x.late ? <> <StatusPill tone="red">{s.t("h_delayed", "Delayed")}</StatusPill></> : null}
                    </td>
                    <td style={x.late ? { color: "#dc2626", fontWeight: 800 } : undefined}>{etaText(x.eta)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Link href={"/dashboard/shipping-line/tracking" as Route} className="dk-note">{s.t("open_tracking", "Open tracking")} →</Link>
      </DashCard>
    ),
    mode: (size) => {
      const total = data.modes.reduce((a, m) => a + m.n, 0);
      return (
        <DashCard size={size} title={s.t("mode_title", "By transport mode")} sub={s.t("mode_sub", "moving + arrived this month")} testId="sldash-mode">
          <Donut
            items={data.modes.map((m) => ({ label: `${modeLabel(m.mode)} · ${n0(m.n)}`, value: m.n }))}
            center={s.t("n_shipments", "{n} shipments").replace("{n}", n0(total))}
            empty={s.t("ship_none", "Nothing is moving right now.")}
          />
        </DashCard>
      );
    },
    route: (size) => (
      <DashCard size={size} title={s.t("route_title", "Busiest routes")} sub={s.t("route_sub", "shipments · moving + this month")} testId="sldash-route">
        {data.routes.length === 0 ? (
          <p className="dk-empty">{s.t("route_none", "No routes recorded yet.")}</p>
        ) : (
          data.routes.map((r) => (
            <DashRow key={r.route} dot="#0f766e" end={<b>{n0(r.n)}</b>}>{r.route}</DashRow>
          ))
        )}
      </DashCard>
    ),
    cus: (size) => (
      <DashCard size={size} title={s.t("cus_title", "Customs & clearing")} testId="sldash-cus">
        <DashRow end={<b>{n0(data.customs.waiting)}</b>}>{s.t("cus_waiting", "Waiting clearance")}</DashRow>
        <DashRow
          end={
            <b style={{ textAlign: "end" }}>
              {data.customs.duty.length ? data.customs.duty.map((d) => <span key={d.currency} style={{ display: "block" }} dir="ltr">{d.currency} {money(d.amount)}</span>) : "0"}
            </b>
          }
        >
          {s.t("cus_duty", "Duty to pay")}
        </DashRow>
        <DashRow end={<b>{n0(data.customs.clearedToday)}</b>}>{s.t("cus_cleared_today", "Cleared today")}</DashRow>
        <DashRow end={<b style={data.customs.docsMissing ? { color: "#dc2626" } : undefined}>{n0(data.customs.docsMissing)}</b>}>{s.t("cus_docs", "Documents missing")}</DashRow>
      </DashCard>
    ),
    orders: (size) => (
      <DashCard size={size} title={s.t("orders_title", "Customer orders")} sub={s.t("orders_sub", "by stage · {n} orders").replace("{n}", n0(data.orders.total))} testId="sldash-orders">
        <Pipeline
          stages={[
            { label: s.t("o_new", "New"), value: data.orders.newOrders, color: "#94a3b8" },
            { label: s.t("o_loading", "Loading"), value: data.orders.loading, color: "#6366f1" },
            { label: s.t("o_on_way", "On the way"), value: data.orders.onTheWay, color: "#2563eb" },
            { label: s.t("st_customs", "Customs"), value: data.orders.customs, color: "#ea580c" },
            { label: s.t("o_delivered", "Delivered"), value: data.orders.delivered, color: "#16a34a" }
          ]}
        />
        <Link href={"/dashboard/clearing-agent/customer-order" as Route} className="dk-note">{s.t("open_orders", "Open customer orders")} →</Link>
      </DashCard>
    ),
    bills: (size) => (
      <DashCard size={size} title={s.t("bills_title", "Transport & clearing bills")} sub={s.t("bills_sub", "unpaid · {n} bills").replace("{n}", n0(data.bills.count))} testId="sldash-bills">
        {data.bills.items.length === 0 ? (
          <p className="dk-empty">{s.t("bills_none", "No unpaid carrier or agent bills.")}</p>
        ) : (
          <>
            {data.bills.items.map((b) => (
              <DashRow key={`${b.name}-${b.currency}`} end={<b style={{ color: "#dc2626" }} dir="ltr">{b.currency} {money(b.amount)}</b>}>{b.name}</DashRow>
            ))}
            {data.bills.totals.length > 0 ? (
              <DashRow end={<b>{data.bills.totals.map((t) => <span key={t.currency} style={{ display: "block" }} dir="ltr">{t.currency} {money(t.amount)}</span>)}</b>}>
                <b>{s.t("bills_total", "Total unpaid")}</b>
              </DashRow>
            ) : null}
          </>
        )}
        <Link href={"/dashboard/clearing-agent/payment-bill-entry" as Route} className="dk-note">{s.t("open_bills", "Open payment bills")} →</Link>
      </DashCard>
    ),
    ctry: (size) => (
      <DashCard
        size={size}
        title={sc.level === "all" ? s.t("ctry_title", "Country hubs") : s.t("ctry_title_branch", "Branch hubs")}
        sub={sc.level === "all" || (sc.level === "country" && isSuperAdmin) ? s.t("ctry_sub", "click a row to open") : s.t("ctry_sub_shipments", "shipments per hub")}
        testId="sldash-ctry"
      >
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{sc.level === "all" ? s.t("col_country", "Country") : s.t("col_branch", "Branch")}</th>
                {sc.level === "all" ? <th className="n">{s.t("col_branches", "Branches")}</th> : null}
                <th className="n">{s.t("st_in_transit", "In transit")}</th>
                <th className="n">{s.t("st_at_port", "At port")}</th>
                <th className="n">{s.t("st_customs", "Customs")}</th>
                <th className="n">{s.t("col_arrived_month", "Arrived this month")}</th>
                <th className="n">{s.t("h_delayed", "Delayed")}</th>
              </tr>
            </thead>
            <tbody>
              {data.hubs.length === 0 ? (
                <tr><td colSpan={7} className="dk-empty">{s.t("hubs_none", "No hubs yet.")}</td></tr>
              ) : (
                data.hubs.map((h) => {
                  const href = hubHref(h.id);
                  return (
                    <tr
                      key={h.id || h.name}
                      data-go={href ? "" : undefined}
                      tabIndex={href ? 0 : undefined}
                      onClick={href ? () => go(href) : undefined}
                      onKeyDown={href ? (e) => { if (e.key === "Enter") go(href); } : undefined}
                    >
                      <td><b>{h.name}</b>{h.code ? ` · ${h.code}` : ""}</td>
                      {sc.level === "all" ? <td className="n">{h.branches == null ? "—" : n0(h.branches)}</td> : null}
                      <td className="n">{n0(h.inTransit)}</td>
                      <td className="n">{n0(h.atPort)}</td>
                      <td className="n">{n0(h.customs)}</td>
                      <td className="n">{n0(h.arrivedMonth)}</td>
                      <td className="n" style={h.delayed ? { color: "#dc2626", fontWeight: 800 } : undefined}>{n0(h.delayed)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </DashCard>
    ),
    quick: (size) => (
      <DashCard size={size} title={s.t("quick_title", "Quick actions")} testId="sldash-quick">
        <QuickLinks
          items={[
            { label: s.t("q_new_order", "New customer order"), href: "/dashboard/clearing-agent/customer-order" },
            { label: s.t("q_tracking", "Tracking"), href: "/dashboard/shipping-line/tracking" },
            { label: s.t("q_customer_bills", "Customer bills"), href: "/dashboard/clearing-agent/customer-bill" }
          ]}
        />
      </DashCard>
    )
  };

  return (
    <DashboardRoot role="shipping_line" testId="shipping-line-dashboard">
      <DemoTopBar
        testId="shipping-line-top"
        level={sc.level === "all" ? "super" : sc.level === "country" ? "country" : "branch"}
        icon={<Ship />}
        title={s.t("title", "Shipping Line Dashboard")}
        onBack={() => router.back()}
        backLabel={g("pa.back", "Back")}
      >
        {isSuperAdmin && sc.level === "all" ? (
          <select
            aria-label={g("dashk.role_country", "Role and country")}
            className={`${demoSelect} max-w-full`}
            value="shipping_line"
            onChange={(e) => router.push(DASHBOARD_ROLE_META[e.target.value as DashboardRole].dashboardHref as Route)}
          >
            {DASHBOARD_ROLES.map((r) => (
              <option key={r} value={r}>
                {g(DASHBOARD_ROLE_META[r].labelKey, DASHBOARD_ROLE_META[r].label)} · {g(DASHBOARD_ROLE_META[r].scopeKey, DASHBOARD_ROLE_META[r].scope)}
              </option>
            ))}
          </select>
        ) : (
          <span className="inline-flex items-center rounded-full border border-white/40 bg-white/15 px-3 py-1 text-xs font-bold" data-testid="shipping-line-scope">
            {g(meta.labelKey, meta.label)} · {scopeName}
          </span>
        )}
        {showBusinessLink ? (
          <Link href={businessHref as Route} className={demoGhostBtn} data-testid="shipping-line-business">
            <Building2 className="h-3.5 w-3.5" aria-hidden />
            {s.t("business_dashboard", "Business dashboard")}
          </Link>
        ) : null}
        {isSuperAdmin ? (
          <Link href={meta.settingsHref as Route} className={demoWhiteBtn} data-testid="shipping-line-dashboard-settings">
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
            {g("dashk.dashboard_settings", "Dashboard settings")}
          </Link>
        ) : null}
        <PagePrintMenu title={s.t("title", "Shipping Line Dashboard")} />
        <button type="button" className={`${demoGhostBtn} w-8 justify-center px-0`} aria-label={g("common.close", "Close")} onClick={() => router.back()}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DemoTopBar>
      {data.error ? <div className="dk-err" role="alert">{data.error}</div> : null}
      <DashboardGrid role="shipping_line" config={config} renderers={R} />
    </DashboardRoot>
  );
}
