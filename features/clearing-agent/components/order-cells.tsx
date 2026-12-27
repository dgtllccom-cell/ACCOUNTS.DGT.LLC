"use client";

import type { ReactNode } from "react";
import { Check, Plane, Ship, Train, Truck } from "lucide-react";
import { Tip, mono, soft, type Head, type WorkTone } from "@/features/clearing-agent/components/journal-table";
import { stageWords } from "@/features/clearing-agent/components/order-stage-words";
import { scenarioLabel } from "@/lib/clearing/customer-order-flows";
import { officePlaces } from "@/lib/clearing/office-work";
import { currentStage, orderStages, type OrderStage } from "@/lib/clearing/order-stages";
import { orderWays, type Way } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";

export type Order = Record<string, any> & { id: string };
export type OrderRow = { o: Order; stages: OrderStage[]; now: OrderStage | null; goods: Array<Record<string, any>>; qty: Array<[string, number]>; gross: number; net: number; tone: WorkTone };
export const num = (v: unknown) => Number(v) || 0;
export const kg = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 3 })} kg`;
export const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
export const clock = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); };
export const uniq = (l: unknown[]) => [...new Set(l.map((x) => String(x ?? "").trim()).filter(Boolean))];
/** The long official name takes a whole column; the full name shows when it is pointed at. */
export const shortCountry = (v: unknown) => String(v || "").replace(/^United Arab Emirates$/, "UAE").replace(/^United Kingdom$/, "UK").replace(/^United States( of America)?$/, "USA");
/** A cell has two lines at most: the thing itself and one line about it. All the rest shows when it is pointed at. */
const two = (top: ReactNode, below?: ReactNode) => <>{top}{below ? <span className={`${soft} whitespace-nowrap`}>{below}</span> : null}</>;
const more = (n: number) => (n > 0 ? ` +${n}` : "");
const word = (lang: string) => (k: string, f: string) => t(lang as never, `com.${k}` as never, f);

export function orderRow(o: Order): OrderRow {
  const stages = orderStages(o), goods = ((o.goods_items ?? []) as any[]).filter((g) => String(g?.goodsName || "").trim()), now = currentStage(stages);
  const units = goods.reduce<Map<string, number>>((m, g) => { const u = String(g.unit || "").toUpperCase(); return m.set(u, (m.get(u) ?? 0) + num(g.quantity)); }, new Map());
  return { o, stages, now, goods, qty: units.size ? [...units] : num(o.goods_quantity) ? [[String(o.goods_unit || "").toUpperCase(), num(o.goods_quantity)]] : [], gross: num(o.goods_gross_weight) || goods.reduce((n, g) => n + num(g.grossWeight || g.totalKg), 0), net: num(o.goods_net_weight) || goods.reduce((n, g) => n + num(g.netWeight), 0),
    // saving the order is not yet work on it
    tone: !now ? "done" : stages.some((s) => s.done && s.key !== "order") ? "yellow" : "red" };
}
/** Where an order was entered. The Super Admin belongs to no branch: then the country the goods start from, and his own name. */
export const placeOfOrder = (lang: string, o: Order) => ({ country: o.branch_country || o.loading_country_name || word(lang)("no_country_yet", "No country yet"), branch: o.branch_name || o.created_by_name || word(lang)("no_branch_yet", "No branch yet") });

export function orderNoCell(o: Order) { return <><b dir="ltr" className={`${mono} whitespace-nowrap text-blue-800 dark:text-blue-300`}>{o.order_no}</b><span className={`${soft} whitespace-nowrap`}>{day(o.order_date || o.created_at)}</span></>; }
export function customerCell(lang: string, o: Order) {
  const tt = word(lang);
  return <><Tip className={`font-bold ${String(o.customer_name || "").length < 24 ? "whitespace-nowrap" : ""}`} title={o.customer_name} rows={[[tt("account_no", "Account No."), o.customer_account_no], [tt("company", "Company"), o.customer_company], [tt("phone", "Phone"), o.customer_phone], [tt("email", "Email"), o.customer_email], [tt("address", "Address"), o.customer_address]]}>{o.customer_name || "—"}</Tip>
    {o.customer_account_no && <span className={`${soft} ${mono} whitespace-nowrap`} dir="ltr">{o.customer_account_no}</span>}</>;
}
export function branchCell(lang: string, o: Order) {
  const tt = word(lang), p = placeOfOrder(lang, o);
  return <><Tip className="font-bold" title={p.branch} rows={[[tt("country", "Country"), p.country], [tt("branch", "Branch"), o.branch_name || tt("no_branch_yet", "No branch yet")], [tt("made_by", "Entered By"), o.created_by_name], [tt("date", "Date"), clock(o.created_at)], [tt("serial_super", "Super Admin Serial"), o.super_admin_serial], [tt("country_serial", "Country Serial"), o.country_serial], [tt("branch_serial", "Branch Serial"), o.branch_serial], [tt("entry_serial", "Entry Serial"), o.entry_serial]]}>{p.branch}</Tip><span className={`${soft} whitespace-nowrap`}>{shortCountry(p.country)}</span></>;
}
const WAY: Record<Way, [string, string, typeof Truck]> = { by_road: ["opt_road_full", "By Road", Truck], by_sea: ["opt_sea_full", "By Sea", Ship], by_air: ["opt_air_full", "By Air", Plane], by_rail: ["opt_rail_full", "By Rail", Train] };
export function modeCell(lang: string, o: Order) {
  const tt = word(lang), l = (uniq(orderWays(o)) as Way[]).map((w) => ({ w, name: tt((WAY[w] ?? WAY.by_road)[0], (WAY[w] ?? WAY.by_road)[1]), I: (WAY[w] ?? WAY.by_road)[2] }));
  return <Tip title={tt("transport_mode_col", "Transport Mode")} rows={l.map((x, i) => [`${i + 1}`, x.name] as [string, ReactNode])} className="!no-underline"><span className="flex gap-1.5 text-blue-700 dark:text-blue-300">{l.map(({ w, name, I }) => <span key={w} role="img" aria-label={name}><I className="h-3.5 w-3.5" /></span>)}</span></Tip>;
}
export function movementCell(lang: string, o: Order) { return <>{o.movement_scenario ? scenarioLabel(lang, o.movement_scenario) : "—"}</>; }
export function goodsCell(lang: string, r: OrderRow) {
  const tt = word(lang), g = r.goods[0];
  if (!g) return <span className="text-slate-500">{r.o.goods_name || tt("jr_no_goods", "Not written yet")}</span>;
  const facts = (x: Record<string, any>): Array<[string, ReactNode]> => [[tt("hs_code_col", "HS Code"), x.goodsChsCode], [tt("brand", "Brand"), x.brandQuality], [tt("size_word", "Size"), x.size], [tt("origin_country", "Origin Country"), x.originCountry], [tt("qty", "Qty"), `${num(x.quantity).toLocaleString("en-US")} ${x.unit || ""}`], [tt("jr_gross", "Gross"), num(x.grossWeight || x.totalKg) ? kg(num(x.grossWeight || x.totalKg)) : ""], [tt("jr_net_col", "Net"), num(x.netWeight) ? kg(num(x.netWeight)) : ""], [tt("bill_warehouse", "Warehouse"), x.warehouseName]];
  return two(<Tip className="whitespace-nowrap font-bold" title={r.goods.length > 1 ? tt("band_goods", "Goods") : g.goodsName} rows={r.goods.length > 1 ? r.goods.map((x) => [x.goodsName, [`${num(x.quantity).toLocaleString("en-US")} ${x.unit || ""}`, x.brandQuality, x.size, x.originCountry].filter(Boolean).join(", ")] as [string, ReactNode]) : facts(g)}>{g.goodsName}{more(r.goods.length - 1)}</Tip>, [g.brandQuality, g.size, shortCountry(g.originCountry)].filter(Boolean).join(", "));
}

/** quantity with its name, and the gross weight; the net weight shows when it is pointed at */
export const amountCell = (lang: string, r: OrderRow) => (r.qty.length || r.gross ? two(<Tip className="whitespace-nowrap font-bold" title={word(lang)("jr_qty", "Total Qty")} rows={[...r.qty.map(([u, n]) => [u, n.toLocaleString("en-US")] as [string, ReactNode]), [word(lang)("jr_gross", "Gross"), r.gross ? kg(r.gross) : ""], [word(lang)("jr_net_col", "Net"), r.net ? kg(r.net) : ""]]}>{r.qty.map(([u, n]) => `${n.toLocaleString("en-US")} ${u}`).join(" + ") || "—"}</Tip>, r.gross ? kg(r.gross) : "") : "—");
/** Who does the customs work of a place: our branch with its user, or another office with its account number. */
export function holderFacts(lang: string, o: Order, key: string): { own: boolean; name: string; under: string; code: string } | null {
  const tt = word(lang), p = officePlaces(o).find((x) => x.key === key), stage = (o.intermediate_stages ?? []).find((s: any) => `stage-${s.id}` === key), code = key === "loading" || key === "receiving" ? o[`${key}_customs_agent_account_code`] : stage?.agentAccountCode;
  if (!p?.needed || (!p.accountName && !p.branchName)) return null;
  return p.external ? { own: false, name: p.accountName, under: tt("other_account", "Other account"), code: code || "" } : { own: true, name: p.userName || p.branchName, under: `${tt("own_branch", "Own branch")}: ${p.branchName}`, code: "" };
}
function officeRow(lang: string, o: Order, key: string): [string, ReactNode] { const h = holderFacts(lang, o, key); return [word(lang)("customs_by", "Customs By"), h && [h.name, h.under, h.code].filter(Boolean).join(", ")]; }
export function sideCell(lang: string, o: Order, side: "loading" | "receiving") {
  const tt = word(lang), port = side === "loading" ? o.exit_border_port_name || o.loading_port_name : o.entry_border_port_name || o.destination_port_name, way = (side === "loading" ? orderWays(o)[0] : orderWays(o).at(-1)) ?? "by_road", country = o[`${side}_country_name`], place = o[`${side}_place`];
  return <><Tip className="whitespace-nowrap font-bold" title={side === "loading" ? tt("loading_country", "Loading Country") : tt("receiving_country", "Receiving Country")} rows={[[tt("country", "Country"), country], [tt("city", "City"), place], [tt("port_border", "Port / Border"), port], [tt("gate", "Gate"), o[`${side}_gate_name`]], [tt("transport_mode_col", "Transport Mode"), word(lang)(...((WAY[way as Way] ?? WAY.by_road).slice(0, 2) as [string, string]))], [tt("date", "Date"), day(o[`${side}_date`])], officeRow(lang, o, side)]}>{shortCountry(country) || place || "—"}</Tip>{country && place && <span className={`${soft} whitespace-nowrap`}>{place}</span>}</>;
}
export function transitCell(lang: string, o: Order) {
  const tt = word(lang), l = ((o.intermediate_stages ?? []) as any[]).filter((s) => s.countryName);
  if (!l.length) return <span className="text-slate-500">{tt("direct_word", "Direct")}</span>;
  return two(<Tip className="whitespace-nowrap font-semibold" title={tt("transit_word", "Transit")} rows={l.map((s) => [s.countryName, [[...new Set([s.entryPoint, s.exitPoint].filter(Boolean))].join(" → "), day(s.arrivalDate), officeRow(lang, o, `stage-${s.id}`)[1]].filter(Boolean).join(", ")] as [string, ReactNode])}>{shortCountry(l[0].countryName)}{more(Math.max(0, l.length - 2))}</Tip>, l[1] && shortCountry(l[1].countryName));
}
export function statusCell(lang: string, r: OrderRow) {
  const tt = word(lang), done = r.stages.filter((s) => s.done).length;
  return <><span className={`flex items-center gap-1.5 whitespace-nowrap font-bold ${r.tone === "done" ? "text-emerald-700 dark:text-emerald-300" : r.tone === "red" ? "text-rose-700 dark:text-rose-300" : "text-amber-800 dark:text-amber-300"}`}>{!r.now && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />}{r.now ? stageWords(lang, r.now).title : tt("jr_delivered", "Delivered")}</span>
    <span className="mt-1 flex items-center gap-2"><span className="flex w-16 gap-0.5" aria-hidden="true">{r.stages.map((x) => <i key={x.key} className={`h-1.5 flex-1 rounded-full ${x.done ? "bg-emerald-600" : x === r.now ? "bg-amber-400" : "bg-slate-300 dark:bg-slate-700"}`} />)}</span><span className="whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-400">{tt("n_of_m", "{n} of {m}").replace("{n}", String(done)).replace("{m}", String(r.stages.length))}</span></span></>;
}
export function nextCell(lang: string, r: OrderRow) {
  const tt = word(lang), s = r.now;
  if (!s) return <span className="text-slate-500">{tt("nothing_open", "Nothing open")}</span>;
  return <Tip className="block min-w-[78px] font-semibold" title={stageWords(lang, s).title} rows={[[tt("work_with", "Who Has the Work"), s.who || tt("jr_not_sent", "Not sent to anyone")], [tt("branch", "Branch"), s.where], [tt("from_word", "From"), s.from], [tt("to_word", "To"), s.to]]}>{stageWords(lang, s).act || stageWords(lang, s).title}</Tip>;
}
/** `branch`: with its own column where the table is not grouped by it already */
export function orderHeads(lang: string, branch: boolean): Head[] {
  const tt = word(lang), a = tt("band_order", "Order"), g = tt("band_goods", "Goods"), w = tt("band_route", "Route and Ports"), s = tt("band_status", "Status");
  return [{ group: a, label: tt("order_no", "Order No."), sub: tt("date", "Date") }, { group: a, label: tt("customer", "Customer"), sub: tt("account_no", "Account No.") }, ...(branch ? [{ group: a, label: tt("branch", "Branch"), sub: tt("country", "Country") }] : []), { group: a, label: tt("mode_word", "Mode"), sub: tt("movement_word", "Movement") },
    { group: g, label: tt("jr_goods_col", "Goods"), sub: `${tt("brand_size", "Brand, Size")}, ${tt("origin_word", "Origin")}` }, { group: g, label: tt("jr_qty", "Total Qty"), sub: tt("jr_gross", "Gross"), end: true },
    { group: w, label: tt("loading_word", "Loading") }, { group: w, label: tt("transit_word", "Transit") }, { group: w, label: tt("receiving_word", "Receiving") },
    { group: s, label: tt("common_status", "Status") }, { group: s, label: tt("next_word", "Next") }];
}
export const orderCells = (lang: string, r: OrderRow, branch: boolean): ReactNode[] => [orderNoCell(r.o), customerCell(lang, r.o), ...(branch ? [branchCell(lang, r.o)] : []), <span key="m" className="block">{modeCell(lang, r.o)}<span className={`${soft} whitespace-nowrap`}>{movementCell(lang, r.o)}</span></span>, goodsCell(lang, r), amountCell(lang, r), sideCell(lang, r.o, "loading"), transitCell(lang, r.o), sideCell(lang, r.o, "receiving"), statusCell(lang, r), nextCell(lang, r)];
export const orderText = (r: OrderRow) => [r.o.order_no, r.o.customer_name, r.o.customer_phone, r.o.customer_account_no, r.o.branch_name, r.o.created_by_name, r.o.entry_serial, r.o.branch_serial, r.o.country_serial, r.o.super_admin_serial, r.o.loading_country_name, r.o.receiving_country_name, r.o.loading_place, r.o.receiving_place, ...(r.o.intermediate_stages ?? []).map((s: any) => s.countryName), r.o.truck_number, ...r.goods.flatMap((g) => [g.goodsName, g.brandQuality, g.size, g.originCountry]), r.now?.who, r.now?.where].join(" ").toLowerCase();
