"use client";

import type { ReactNode } from "react";
import { Check, Phone, Plane, Ship, Train, Truck } from "lucide-react";
import { Tip, mono, soft, type Head, type WorkTone } from "@/features/clearing-agent/components/journal-table";
import { StageIcon, stageWords } from "@/features/clearing-agent/components/order-stage-words";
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

export function orderNoCell(o: Order) { return <><b dir="ltr" className={`${mono} whitespace-nowrap text-blue-800 dark:text-blue-300`}>{o.order_no}</b><span className={soft}>{day(o.order_date || o.created_at)}</span></>; }
export function customerCell(lang: string, o: Order) {
  const tt = word(lang);
  return <><Tip className="font-bold" title={o.customer_name} rows={[[tt("account_no", "Account No."), o.customer_account_no], [tt("company", "Company"), o.customer_company], [tt("phone", "Phone"), o.customer_phone], [tt("email", "Email"), o.customer_email], [tt("address", "Address"), o.customer_address]]}>{o.customer_name || "—"}</Tip>
    {o.customer_account_no && <span className={`${soft} ${mono}`} dir="ltr">{o.customer_account_no}</span>}{o.customer_phone && <a href={`tel:${o.customer_phone}`} dir="ltr" onClick={(e) => e.stopPropagation()} className="mt-0.5 flex w-fit items-center gap-1 text-[11px] text-slate-600 hover:text-blue-700 dark:text-slate-400"><Phone className="h-3 w-3" />{o.customer_phone}</a>}</>;
}
export function branchCell(lang: string, o: Order) {
  const tt = word(lang), p = placeOfOrder(lang, o);
  return <><Tip className="font-bold" title={p.branch} rows={[[tt("country", "Country"), p.country], [tt("branch", "Branch"), o.branch_name || tt("no_branch_yet", "No branch yet")], [tt("made_by", "Entered By"), o.created_by_name], [tt("date", "Date"), clock(o.created_at)], [tt("serial_super", "Super Admin Serial"), o.super_admin_serial], [tt("country_serial", "Country Serial"), o.country_serial], [tt("branch_serial", "Branch Serial"), o.branch_serial], [tt("entry_serial", "Entry Serial"), o.entry_serial]]}>{p.branch}</Tip><span className={soft}>{p.country}</span></>;
}
const WAY: Record<Way, [string, string, typeof Truck]> = { by_road: ["opt_road_full", "By Road", Truck], by_sea: ["opt_sea_full", "By Sea", Ship], by_air: ["opt_air_full", "By Air", Plane], by_rail: ["opt_rail_full", "By Rail", Train] };
export function modeCell(lang: string, o: Order) { return <span className="flex flex-col gap-1">{uniq(orderWays(o)).map((w) => { const [k, f, I] = WAY[w as Way] ?? WAY.by_road; return <span key={w} className="flex items-center gap-1.5 whitespace-nowrap font-semibold"><I className="h-4 w-4 text-blue-700 dark:text-blue-300" />{word(lang)(k, f)}</span>; })}</span>; }
export function movementCell(lang: string, o: Order) { return <b className="font-semibold">{o.movement_scenario ? scenarioLabel(lang, o.movement_scenario) : "—"}</b>; }
export function goodsCell(lang: string, r: OrderRow) {
  const tt = word(lang);
  if (!r.goods.length) return <span className="text-slate-500">{r.o.goods_name || tt("jr_no_goods", "Not written yet")}</span>;
  return <span className="block space-y-1.5">{r.goods.map((g, i) => <span key={i} className="block"><Tip className="font-bold" title={g.goodsName} rows={[[tt("hs_code_col", "HS Code"), g.goodsChsCode], [tt("brand", "Brand"), g.brandQuality], [tt("size_word", "Size"), g.size], [tt("origin_country", "Origin Country"), g.originCountry], [tt("qty", "Qty"), `${num(g.quantity).toLocaleString("en-US")} ${g.unit || ""}`], [tt("jr_gross", "Gross"), num(g.grossWeight || g.totalKg) ? kg(num(g.grossWeight || g.totalKg)) : ""], [tt("jr_net_col", "Net"), num(g.netWeight) ? kg(num(g.netWeight)) : ""], [tt("bill_warehouse", "Warehouse"), g.warehouseName]]}>{g.goodsName}</Tip>{(g.brandQuality || g.size) && <span className={soft}>{[g.brandQuality, g.size].filter(Boolean).join(", ")}</span>}</span>)}</span>;
}
export const originCell = (r: OrderRow) => uniq(r.goods.map((g) => g.originCountry)).join(", ") || uniq([r.o.goods_origin_country_name]).join("") || "—";
export const qtyCell = (r: OrderRow) => (r.qty.length ? <span className="block space-y-0.5">{r.qty.map(([u, n]) => <span key={u} className="block whitespace-nowrap"><b>{n.toLocaleString("en-US")}</b> <span className="text-[11px] text-slate-600 dark:text-slate-400">{u}</span></span>)}</span> : "—");
export const weightCell = (lang: string, r: OrderRow) => (r.gross || r.net ? <span className="block whitespace-nowrap"><span className="text-[11px] text-slate-600 dark:text-slate-400">{word(lang)("jr_gross", "Gross")}</span> <b>{r.gross ? kg(r.gross) : "—"}</b><span className="mt-0.5 block"><span className="text-[11px] text-slate-600 dark:text-slate-400">{word(lang)("jr_net_col", "Net")}</span> <b>{r.net ? kg(r.net) : "—"}</b></span></span> : "—");
/** Who does the customs work of a place: our branch with its user, or another office with its account number. */
export function holderFacts(lang: string, o: Order, key: string): { own: boolean; name: string; under: string; code: string } | null {
  const tt = word(lang), p = officePlaces(o).find((x) => x.key === key), stage = (o.intermediate_stages ?? []).find((s: any) => `stage-${s.id}` === key), code = key === "loading" || key === "receiving" ? o[`${key}_customs_agent_account_code`] : stage?.agentAccountCode;
  if (!p?.needed || (!p.accountName && !p.branchName)) return null;
  return p.external ? { own: false, name: p.accountName, under: tt("other_account", "Other account"), code: code || "" } : { own: true, name: p.userName || p.branchName, under: `${tt("own_branch", "Own branch")}: ${p.branchName}`, code: "" };
}
function officeRow(lang: string, o: Order, key: string): [string, ReactNode] { const h = holderFacts(lang, o, key); return [word(lang)("customs_by", "Customs By"), h && [h.name, h.under, h.code].filter(Boolean).join(", ")]; }
export function sideCell(lang: string, o: Order, side: "loading" | "receiving") {
  const tt = word(lang), port = side === "loading" ? o.exit_border_port_name || o.loading_port_name : o.entry_border_port_name || o.destination_port_name, way = (side === "loading" ? orderWays(o)[0] : orderWays(o).at(-1)) ?? "by_road", country = o[`${side}_country_name`], place = o[`${side}_place`];
  return <><Tip className="font-bold" title={side === "loading" ? tt("loading_country", "Loading Country") : tt("receiving_country", "Receiving Country")} rows={[[tt("country", "Country"), country], [tt("city", "City"), place], [tt("port_border", "Port / Border"), port], [tt("gate", "Gate"), o[`${side}_gate_name`]], [tt("transport_mode_col", "Transport Mode"), word(lang)(WAY[way as Way][0], WAY[way as Way][1])], [tt("date", "Date"), day(o[`${side}_date`])], officeRow(lang, o, side)]}>{country || place || "—"}</Tip>{country && place && <span className={soft}>{place}</span>}{o[`${side}_date`] && <span className={soft}>{day(o[`${side}_date`])}</span>}</>;
}
export function transitCell(lang: string, o: Order) {
  const tt = word(lang), l = ((o.intermediate_stages ?? []) as any[]).filter((s) => s.countryName);
  return l.length ? <span className="flex flex-col gap-1">{l.map((s) => <Tip key={s.id} className="text-[11.5px]" title={s.countryName} rows={[[tt("entry", "Entry"), s.entryPoint], [tt("exit", "Exit"), s.exitPoint], [tt("date", "Date"), day(s.arrivalDate)], [tt("onward_by", "Onward"), s.onwardMode && tt(WAY[s.onwardMode as Way][0], WAY[s.onwardMode as Way][1])], officeRow(lang, o, `stage-${s.id}`)]}>{s.countryName}</Tip>)}</span> : <span className="text-slate-500">{tt("direct_word", "Direct")}</span>;
}
export function statusCell(lang: string, r: OrderRow) {
  const tt = word(lang), done = r.stages.filter((s) => s.done).length;
  return <><span className={`flex items-center gap-1.5 font-bold ${r.tone === "done" ? "text-emerald-700 dark:text-emerald-300" : r.tone === "red" ? "text-rose-700 dark:text-rose-300" : "text-amber-800 dark:text-amber-300"}`}>{r.now ? <StageIcon s={r.now} className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" strokeWidth={3} />}{r.now ? stageWords(lang, r.now).title : tt("jr_delivered", "Delivered")}</span>
    <span className="mt-1.5 flex items-center gap-2"><span className="flex w-28 gap-0.5" aria-hidden="true">{r.stages.map((x) => <i key={x.key} className={`h-1.5 flex-1 rounded-full ${x.done ? "bg-emerald-600" : x === r.now ? "bg-amber-400" : "bg-slate-300 dark:bg-slate-700"}`} />)}</span><span className="whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-400">{tt("n_of_m", "{n} of {m}").replace("{n}", String(done)).replace("{m}", String(r.stages.length))}</span></span></>;
}
export function nextCell(lang: string, r: OrderRow) {
  const tt = word(lang), s = r.now;
  if (!s) return <span className="text-slate-500">{tt("nothing_open", "Nothing open")}</span>;
  return <><Tip className="font-semibold" title={stageWords(lang, s).title} rows={[[tt("work_with", "Who Has the Work"), s.who], [tt("branch", "Branch"), s.where], [tt("from_word", "From"), s.from], [tt("to_word", "To"), s.to]]}>{stageWords(lang, s).act || stageWords(lang, s).title}</Tip><span className={soft}>{s.who || s.where ? [s.who, s.where].filter(Boolean).join(", ") : tt("jr_not_sent", "Not sent to anyone")}</span></>;
}
export function orderHeads(lang: string): Head[] {
  const tt = word(lang), a = tt("band_order", "Order"), g = tt("band_goods", "Goods"), w = tt("band_route", "Route and Ports"), s = tt("band_status", "Status");
  return [{ group: a, label: tt("order_no", "Order No."), sub: tt("date", "Date") }, { group: a, label: tt("jr_customer", "Customer Account"), sub: tt("account_no", "Account No."), width: 130 }, { group: a, label: tt("branch", "Branch"), sub: tt("country", "Country"), width: 120 }, { group: a, label: tt("mode_word", "Mode") }, { group: a, label: tt("movement_word", "Movement"), width: 90 },
    { group: g, label: tt("jr_goods_col", "Goods"), sub: tt("brand_size", "Brand, Size"), width: 140 }, { group: g, label: tt("origin_word", "Origin") }, { group: g, label: tt("jr_qty", "Total Qty"), end: true }, { group: g, label: tt("weight_word", "Weight"), end: true },
    { group: w, label: tt("loading_country", "Loading Country"), width: 110 }, { group: w, label: tt("transit_word", "Transit"), width: 80 }, { group: w, label: tt("receiving_country", "Receiving Country"), width: 110 },
    { group: s, label: tt("common_status", "Status"), width: 170 }, { group: s, label: tt("next_word", "Next"), width: 130 }];
}
export const orderCells = (lang: string, r: OrderRow): ReactNode[] => [orderNoCell(r.o), customerCell(lang, r.o), branchCell(lang, r.o), modeCell(lang, r.o), movementCell(lang, r.o), goodsCell(lang, r), originCell(r), qtyCell(r), weightCell(lang, r), sideCell(lang, r.o, "loading"), transitCell(lang, r.o), sideCell(lang, r.o, "receiving"), statusCell(lang, r), nextCell(lang, r)];
export const orderText = (r: OrderRow) => [r.o.order_no, r.o.customer_name, r.o.customer_phone, r.o.customer_account_no, r.o.branch_name, r.o.created_by_name, r.o.entry_serial, r.o.branch_serial, r.o.country_serial, r.o.super_admin_serial, r.o.loading_country_name, r.o.receiving_country_name, r.o.loading_place, r.o.receiving_place, ...(r.o.intermediate_stages ?? []).map((s: any) => s.countryName), r.o.truck_number, ...r.goods.flatMap((g) => [g.goodsName, g.brandQuality, g.size, g.originCountry]), r.now?.who, r.now?.where].join(" ").toLowerCase();
