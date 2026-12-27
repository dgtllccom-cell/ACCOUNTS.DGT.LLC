"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ArrowRightLeft, BookOpen, Check, ChevronDown, ClipboardList, FolderOpen, Landmark, MoreVertical, Package, Plane, Radio, Ship, Train, Truck, X } from "lucide-react";
import { demoNewBtn } from "@/components/design/demo-kit";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { SendToCustomsForm } from "@/features/clearing-agent/components/customs-form-select";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiGet, apiPost } from "@/lib/api/client";
import { officePlaces } from "@/lib/clearing/office-work";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { currentStage, orderEvents, orderStages, phaseOf, type OrderEvent, type OrderStage, type Phase } from "@/lib/clearing/order-stages";
import { Cell } from "@/features/clearing-agent/components/clearing-band";
import { t } from "@/lib/i18n/ui";

type Order = Record<string, any> & { id: string };
type Row = { o: Order; stages: OrderStage[]; now: OrderStage | null; phase: Phase; goods: Array<Record<string, any>>; qty: number; gross: number; net: number; unit: string; countries: string[]; branches: string[] };
const REFRESH = 15_000;
const num = (v: unknown) => Number(v) || 0;
const kg = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 3 })} kg`;
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const clock = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); };
const uniq = (l: unknown[]) => [...new Set(l.map((x) => String(x ?? "").trim()).filter(Boolean))];

function rowOf(o: Order): Row {
  const stages = orderStages(o), goods = ((o.goods_items ?? []) as any[]).filter((g) => String(g?.goodsName || "").trim());
  const units = uniq(goods.map((g) => String(g.unit || "").toUpperCase())), places = officePlaces(o);
  return {
    o, stages, now: currentStage(stages), phase: phaseOf(stages), goods, qty: num(o.goods_quantity) || goods.reduce((n, g) => n + num(g.quantity), 0), gross: num(o.goods_gross_weight) || goods.reduce((n, g) => n + num(g.grossWeight || g.totalKg), 0), net: num(o.goods_net_weight) || goods.reduce((n, g) => n + num(g.netWeight), 0), unit: units.length === 1 ? units[0] : "",
    countries: uniq([o.loading_country_name, ...((o.intermediate_stages ?? []) as any[]).map((s) => s.countryName), o.receiving_country_name]),
    branches: uniq([o.branch_name, ...places.filter((p) => p.needed && !p.external).map((p) => p.branchName), ...Object.values((o.sent_to ?? {}) as Record<string, any>).map((s) => s?.branchName)])
  };
}

/** The words of one step, the same in the table, the step list and the messages. */
export function stageWords(lang: string, s: OrderStage): { title: string; done: string; act: string } {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f), fill = (x: string) => x.replace("{place}", s.place).replace("{to}", s.to || "");
  if (s.kind === "order") return { title: tt("jr_order", "Order entry"), done: tt("jr_order_done", "Order saved"), act: "" };
  if (s.kind === "truck") return { title: tt("jr_truck", "Truck and loading"), done: tt("jr_truck_done", "Truck confirmed"), act: tt("jr_open_step", "Open this step") };
  if (s.kind === "goods") return { title: tt("jr_goods", "Goods entry"), done: tt("jr_goods_done", "Goods completed"), act: tt("jr_open_step", "Open this step") };
  if (s.kind === "customs") return { title: fill(tt("jr_customs", "Customs, {place}")), done: fill(tt("jr_customs_done", "Customs cleared, {place}")), act: tt("jr_customs_act", "Customs cleared") };
  if (s.last) return { title: tt("jr_last", "To the last place"), done: tt("jr_delivered", "Delivered"), act: tt("jr_delivered", "Delivered") };
  if (s.way === "by_road") return { title: tt("jr_road", "By road"), done: tt("jr_road_done", "Truck arrived"), act: tt("jr_road_done", "Truck arrived") };
  if (s.way === "by_sea") return { title: tt("jr_sea", "By sea"), done: tt("jr_sea_done", "Ship arrived"), act: tt("jr_sea_done", "Ship arrived") };
  if (s.way === "by_air") return { title: tt("jr_air", "By air"), done: tt("jr_air_done", "Flight arrived"), act: tt("jr_air_done", "Flight arrived") };
  return { title: tt("jr_rail", "By train"), done: tt("jr_rail_done", "Train arrived"), act: tt("jr_rail_done", "Train arrived") };
}
const StageIcon = ({ s, className = "h-4 w-4" }: { s: OrderStage; className?: string }) => { const I = s.kind === "order" ? ClipboardList : s.kind === "truck" ? Truck : s.kind === "goods" ? Package : s.kind === "customs" ? Landmark : s.way === "by_sea" ? Ship : s.way === "by_air" ? Plane : s.way === "by_rail" ? Train : Truck; return <I className={className} />; };
const between = (s: OrderStage) => (s.from && s.to ? <>{s.from} <ArrowRight className="inline h-3 w-3 rtl:rotate-180" /> {s.to}</> : s.from || s.to || "");

/** One message of the live line. */
function EventText({ lang, e }: { lang: string; e: OrderEvent }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f);
  const text = e.what === "created" ? tt("jr_order_done", "Order saved") : e.what === "sent" ? `${e.stage ? stageWords(lang, e.stage).title : tt("jr_work", "Work")}: ${tt("jr_sent_to", "sent to {who}").replace("{who}", e.to || "—")}`
    : e.what === "office" ? `${tt("jr_customs", "Customs, {place}").replace("{place}", e.place || "")}: ${tt("jr_given_to", "given to {who}").replace("{who}", e.to || "—")}`
    : e.what === "bill_admin" ? `${tt("jr_bill", "Bill {no}").replace("{no}", e.bill || "")}: ${tt("jr_bill_admin", "sent to the admin")}` : e.what === "bill_posted" ? `${tt("jr_bill", "Bill {no}").replace("{no}", e.bill || "")}: ${tt("jr_bill_posted", "posted in the ledger")}`
    : e.stage ? stageWords(lang, e.stage).done : "";
  return <><b>{text}</b>{e.stage?.kind === "move" && <span className="text-slate-600 dark:text-slate-300"> {between(e.stage)}</span>}{e.note && <span className="text-slate-600 dark:text-slate-300">, {e.note}</span>}</>;
}

/**
 * All clearing work in one table. "transfer" is the Customer Order Transfer page: loading, receiving, goods, weights and where the order is.
 * "journal" is the Clearing Journal: the same orders by their serials for the super admin, the country and the branch.
 * The list reads itself again, so a step done by another user appears here without pressing anything.
 */
export function ClearingJournal({ lang, view, onTransfer }: { lang: string; view: "transfer" | "journal"; /** opens the transfer window of an order */ onTransfer?: (orderId: string) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f);
  const [orders, setOrders] = useState<Order[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [find, setFind] = useState("");
  const [only, setOnly] = useState<{ phase?: Phase; unit?: string; country?: string; branch?: string }>({});
  const [open, setOpen] = useState("");
  const [customs, setCustoms] = useState("");
  const [feed, setFeed] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [readAt, setReadAt] = useState<Date | null>(null);
  const known = useRef<Set<string> | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiGet<any>("/api/erp/clearing-agent/customer-order"), list: Order[] = Array.isArray(res) ? res : res?.data ?? [];
      const ids = list.flatMap(orderEvents).map((e) => e.id);
      if (known.current) { const news = ids.filter((i) => !known.current!.has(i)); if (news.length) { setFresh(new Set(news)); setTimeout(() => setFresh(new Set()), 9000); } }
      known.current = new Set(ids);
      setOrders(list); setState("ready"); setReadAt(new Date());
    } catch { setState((s) => (s === "ready" ? s : "failed")); }
  }, []);
  useEffect(() => {
    void load();
    const again = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(again, REFRESH);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load]);

  const all = useMemo(() => orders.map(rowOf), [orders]);
  const events = useMemo(() => orders.flatMap(orderEvents).sort((a, b) => b.at.localeCompare(a.at)), [orders]);
  const holder = (r: Row) => (!r.now ? "" : r.now.whoKind === "office" ? tt("jr_other_office", "Other office") : r.now.whoKind === "carrier" ? tt("jr_on_way", "On the way") : r.now.where || tt("jr_not_sent", "Not sent to anyone"));
  const words = find.trim().toLowerCase();
  const rows = all.filter((r) => (!only.phase || r.phase === only.phase) && (!only.unit || r.goods.some((g) => String(g.unit).toUpperCase() === only.unit)) && (!only.country || r.countries.includes(only.country)) && (!only.branch || (view === "transfer" ? holder(r) === only.branch : r.branches.includes(only.branch)))
    && (!words || [r.o.order_no, r.o.customer_name, r.o.entry_serial, r.o.branch_serial, r.o.country_serial, r.o.super_admin_serial, ...r.countries, r.o.truck_number, ...r.goods.map((g) => g.goodsName), r.now?.who, r.now?.where].join(" ").toLowerCase().includes(words)));

  const pick = (on: boolean, label: string, press: () => void) => <button type="button" aria-pressed={on} onClick={press} className={`text-start font-semibold hover:underline ${on ? "text-blue-700 underline dark:text-blue-300" : ""}`}>{label}</button>;
  const phases: Array<[Phase, string]> = [["truck", tt("jr_truck", "Truck and loading")], ["goods", tt("jr_goods", "Goods entry")], ["customs", tt("jr_in_customs", "In customs")], ["way", tt("jr_on_way", "On the way")], ["delivered", tt("jr_delivered", "Delivered")]];
  const tally = (names: string[]) => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const unitSum = [...all.flatMap((r) => r.goods).reduce<Map<string, number>>((m, g) => { const u = String(g.unit || "").toUpperCase(); return u ? m.set(u, (m.get(u) ?? 0) + num(g.quantity)) : m; }, new Map<string, number>())];
  const total = (f: (r: Row) => number) => all.reduce((n, r) => n + f(r), 0);
  const same = <K extends keyof typeof only>(k: K, v: (typeof only)[K]) => () => setOnly({ ...only, [k]: only[k] === v ? undefined : v });
  const statusRows = phases.map(([p, name]) => [pick(only.phase === p, name, same("phase", p)), all.filter((r) => r.phase === p).length] as [ReactNode, ReactNode]);
  const cards = view === "transfer" ? [
    { title: tt("jr_by_status", "By Status"), sub: tt("jr_by_status_sub", "Where the orders are now"), value: `${all.length} ${tt("jr_orders", "orders")}`, rows: statusRows },
    { title: tt("jr_by_qty", "By Quantity"), sub: tt("jr_by_qty_sub", "All goods of these orders"), value: kg(total((r) => r.gross)), rows: [...unitSum.map(([u, n]) => [pick(only.unit === u, u, same("unit", u)), n.toLocaleString("en-US")] as [ReactNode, ReactNode]), [tt("jr_net", "Net weight"), kg(total((r) => r.net))] as [ReactNode, ReactNode]] },
    { title: tt("jr_by_branch", "By Branch"), sub: tt("jr_by_branch_sub", "Who has the work now"), value: `${all.filter((r) => r.now).length} ${tt("jr_open_orders", "open")}`, rows: tally(all.filter((r) => r.now).map(holder)).map(([b, n]) => [pick(only.branch === b, b, same("branch", b)), n] as [ReactNode, ReactNode]) }
  ] : [
    { title: tt("card_super", "Super Admin"), sub: tt("card_super_sub", "All countries and branches"), value: `${all.length} ${tt("jr_orders", "orders")}`, rows: statusRows },
    { title: tt("card_country", "Country Admin"), sub: only.country || tt("jr_country_sub", "Orders that pass each country"), value: `${uniq(all.flatMap((r) => r.countries)).length} ${tt("jr_countries", "countries")}`, rows: tally(all.flatMap((r) => r.countries)).map(([c, n]) => [pick(only.country === c, c, same("country", c)), n] as [ReactNode, ReactNode]) },
    { title: tt("jr_branch_admin", "Branch Admin"), sub: only.branch || tt("jr_branch_sub", "Orders with work at each branch"), value: `${uniq(all.flatMap((r) => r.branches)).length} ${tt("jr_branches", "branches")}`, rows: tally(all.flatMap((r) => r.branches)).map(([b, n]) => [pick(only.branch === b, b, same("branch", b)), n] as [ReactNode, ReactNode]) }
  ];

  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", th = "whitespace-nowrap px-3 py-2.5 !text-start font-semibold", td = "px-3 py-3 align-top", soft = "mt-0.5 block text-slate-600 dark:text-slate-400";
  const side = (o: Order, s: "loading" | "receiving") => { const point = s === "loading" ? o.exit_border_port_name || o.loading_port_name : o.entry_border_port_name || o.destination_port_name; return <><b>{[o[`${s}_place`], o[`${s}_country_name`]].filter(Boolean).join(", ") || "—"}</b>{point && <span className={soft}>{point}</span>}<span className={soft}>{day(o[`${s}_date`])}</span></>; };
  const nowCell = (r: Row) => {
    const s = r.now, done = r.stages.filter((x) => x.done).length;
    return <>
      <span className={`flex items-center gap-1.5 font-bold ${s ? "text-blue-800 dark:text-blue-300" : "text-emerald-700 dark:text-emerald-300"}`}>{s ? <StageIcon s={s} className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" strokeWidth={3} />}{s ? stageWords(lang, s).title : tt("jr_delivered", "Delivered")}</span>
      {s && <span className={soft}>{s.who || s.where ? [s.who, s.where].filter(Boolean).join(", ") : tt("jr_not_sent", "Not sent to anyone")}</span>}
      <span className="mt-1.5 flex items-center gap-2"><span className="flex w-32 gap-0.5" aria-hidden="true">{r.stages.map((x) => <i key={x.key} className={`h-1.5 flex-1 rounded-full ${x.done ? "bg-emerald-600" : x === s ? "bg-blue-600 motion-safe:animate-pulse" : "bg-slate-200 dark:bg-slate-700"}`} />)}</span><span className="whitespace-nowrap text-slate-600 dark:text-slate-400">{tt("n_of_m", "{n} of {m}").replace("{n}", String(done)).replace("{m}", String(r.stages.length))}</span></span>
    </>;
  };
  const goodsCell = (r: Row) => (r.goods.length ? r.goods.map((g, i) => <span key={i} className={i ? "mt-1 block" : "block"}><b>{g.goodsName}</b>{r.goods.length > 1 && <span className="text-slate-600 dark:text-slate-400">, {num(g.quantity).toLocaleString("en-US")} {g.unit}</span>}</span>) : <span className="text-slate-500">{tt("jr_no_goods", "Not written yet")}</span>);
  const bills = (o: Order) => { const l = orderBills(o).filter((b) => b.serials); return l.length ? tt("n_of_m", "{n} of {m}").replace("{n}", String(l.filter((b) => b.status === "posted").length)).replace("{m}", String(l.length)) : "—"; };
  const heads = view === "transfer" ? [tt("order_no", "Order No."), tt("jr_customer", "Customer Account"), tt("jr_loading", "Loading"), tt("jr_receiving", "Receiving"), tt("jr_goods_col", "Goods"), tt("jr_qty", "Total Qty"), tt("jr_gross", "Gross"), tt("jr_net_col", "Net"), tt("jr_now", "Now At")]
    : [tt("order_no", "Order No."), `${tt("card_super", "Super Admin")} / ${tt("jr_country", "Country")}`, `${tt("branch", "Branch")} / ${tt("jr_entry", "Entry")}`, tt("jr_customer", "Customer Account"), tt("route", "Route"), tt("jr_goods_col", "Goods"), tt("jr_now", "Now At"), tt("jr_bills_posted", "Bills Posted")];
  const mono = `${td} whitespace-nowrap font-mono`, latest = events[0];

  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid={`clearing-${view}`}>
      <ClearingBand lang={lang} title={view === "transfer" ? tt("jr_transfer_title", "Customer Order Transfer") : tt("jr_title", "Clearing Journal")} icon={view === "transfer" ? <ArrowRightLeft /> : <BookOpen />} search={find} onSearch={setFind} searchPlaceholder={tt("jr_find", "Search order, customer, goods, truck or serial")} onRefresh={() => void load()} printId="clearing-journal-table">
        <Link href="/dashboard/clearing-agent/customer-order" className={demoNewBtn}>{tt("jr_new", "+ New Order")}</Link>
      </ClearingBand>

      {state === "ready" && all.length > 0 && <KpiCards3 cards={cards} />}

      {latest && (
        <section className={card} data-testid="live-line">
          <button type="button" aria-expanded={feed} onClick={() => setFeed(!feed)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-start text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <span className="flex shrink-0 items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300"><Radio className="h-4 w-4" />{tt("jr_live", "Live")}</span>
            <span key={latest.id} className="min-w-0 flex-1 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1" aria-live="polite"><span className="font-mono font-bold text-blue-800 dark:text-blue-300" dir="ltr">{latest.orderNo}</span> <EventText lang={lang} e={latest} /><span className="text-slate-600 dark:text-slate-400"> {[latest.by, clock(latest.at)].filter(Boolean).join(", ")}</span></span>
            {readAt && <span className="hidden shrink-0 text-slate-500 md:inline">{tt("jr_read_at", "Updated {time}").replace("{time}", readAt.toLocaleTimeString("en-GB"))}</span>}
            <span className="flex shrink-0 items-center gap-1 font-bold text-blue-700 dark:text-blue-300">{tt("jr_messages", "Messages")} ({events.length})<ChevronDown className={`h-4 w-4 transition-transform ${feed ? "rotate-180" : ""}`} /></span>
          </button>
          {feed && <ol className="m-0 max-h-72 list-none overflow-y-auto border-t border-slate-200 p-0 text-xs dark:border-slate-800" data-testid="live-feed">{events.slice(0, 60).map((e) => (
            <li key={e.id} className={`flex flex-wrap gap-x-3 gap-y-0.5 border-b border-slate-100 px-3.5 py-2 last:border-0 dark:border-slate-800 ${fresh.has(e.id) ? "bg-emerald-50 dark:bg-emerald-950/40" : ""}`}>
              <span className="w-28 shrink-0 text-slate-600 dark:text-slate-400">{clock(e.at)}</span>
              <button type="button" dir="ltr" onClick={() => { setFind(""); setOnly({}); setOpen(e.orderId); }} className="shrink-0 font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{e.orderNo}</button>
              <span className="min-w-[200px] flex-1"><EventText lang={lang} e={e} /></span><span className="text-slate-600 dark:text-slate-400">{e.by}</span>
            </li>))}</ol>}
        </section>
      )}

      {Object.values(only).some(Boolean) && <button type="button" onClick={() => setOnly({})} className="flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{tt("jr_show_all", "Show all orders")}</button>}

      {state !== "ready" ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("jr_failed", "The orders could not be read. Press Refresh.") : tt("reading", "Reading...")}</p>
        : !rows.length ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{all.length ? tt("jr_no_match", "No order matches.") : tt("jr_empty", "No order yet. Save a customer order and it comes here.")}</p> : (
          <section id="clearing-journal-table" className={card}><div className="overflow-x-auto"><table className="w-full border-collapse text-xs" data-testid="journal-table">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"><tr>{heads.map((h) => <th key={h} className={th}>{h}</th>)}<th data-print-exclude className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
            <tbody>{rows.map((r) => {
              const { o } = r, on = open === o.id, news = [...fresh].some((i) => i.startsWith(`${o.id}|`));
              return <Fragment key={o.id}>
                <tr data-testid="journal-row" onClick={() => setOpen(on ? "" : o.id)} className={`cursor-pointer border-b border-slate-100 transition-colors dark:border-slate-800 ${news ? "bg-emerald-50 dark:bg-emerald-950/40" : on ? "bg-blue-50/60 dark:bg-blue-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}>
                  <Cell className={`${td} whitespace-nowrap`}><button type="button" data-print-text aria-expanded={on} dir="ltr" className="font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{o.order_no}</button><span className={soft}>{day(o.created_at)}</span></Cell>
                  {view === "transfer" ? <>
                    <Cell className={`${td} min-w-[130px]`}><b>{o.customer_name || "—"}</b><span className={soft}>{o.movement_scenario || ""}</span></Cell>
                    <Cell className={`${td} min-w-[150px]`}>{side(o, "loading")}</Cell><Cell className={`${td} min-w-[150px]`}>{side(o, "receiving")}</Cell>
                    <Cell className={`${td} min-w-[140px]`}>{goodsCell(r)}</Cell>
                    <Cell className={`${td} whitespace-nowrap font-bold`}>{r.qty ? r.qty.toLocaleString("en-US") : "—"}{r.unit && <span className="block font-normal text-slate-600 dark:text-slate-400">{r.unit}</span>}</Cell>
                    <Cell className={`${td} whitespace-nowrap`}>{r.gross ? kg(r.gross) : "—"}</Cell><Cell className={`${td} whitespace-nowrap font-bold`}>{r.net ? kg(r.net) : "—"}</Cell>
                  </> : <>
                    <Cell className={mono} dir="ltr">{o.super_admin_serial || "—"}<span className={soft}>{o.country_serial || "—"}</span></Cell><Cell className={mono} dir="ltr">{o.branch_serial || "—"}<span className={soft}>{o.entry_serial || "—"}</span></Cell>
                    <Cell className={`${td} min-w-[100px] font-bold`}>{o.customer_name || "—"}</Cell><Cell className={`${td} min-w-[130px]`}>{r.countries.join(" → ") || "—"}</Cell><Cell className={`${td} min-w-[110px]`}>{goodsCell(r)}{r.gross > 0 && <span className={soft}>{kg(r.gross)}</span>}</Cell>
                  </>}
                  <Cell className={`${td} min-w-[190px]`} data-testid="now-at">{nowCell(r)}</Cell>
                  {view === "journal" && <Cell className={`${td} whitespace-nowrap`}>{bills(o)}</Cell>}
                  <Cell className={`${td} text-end`} data-print-exclude onClick={(e) => e.stopPropagation()}><RowMenu lang={lang} o={o} onSteps={() => setOpen(on ? "" : o.id)} onTransfer={onTransfer} onCustoms={() => setCustoms(o.id)} /></Cell>
                </tr>
                {on && <tr data-print-exclude className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40"><td colSpan={heads.length + 1} className="p-0"><OrderSteps lang={lang} row={r} fresh={fresh} onSaved={load} /></td></tr>}
              </Fragment>;
            })}</tbody>
          </table></div></section>
        )}
      {customs && orders.some((o) => o.id === customs) && <SendToCustomsForm lang={lang} order={orders.find((o) => o.id === customs)!} onClose={() => setCustoms("")} onSent={load} />}
    </div>
  );
}

function RowMenu({ lang, o, onSteps, onTransfer, onCustoms }: { lang: string; o: Order; onSteps: () => void; onCustoms: () => void; onTransfer?: (id: string) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f), [open, setOpen] = useState(false), item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800";
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={`${tt("more", "More")}, ${o.order_no}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-56 p-1.5 text-xs text-slate-900 dark:text-white">
      <button type="button" className={item} onClick={() => { setOpen(false); onSteps(); }}><ClipboardList className="h-4 w-4 text-slate-500" />{tt("jr_steps", "Steps and messages")}</button>
      <Link href={`/dashboard/clearing-agent/customer-order?id=${o.id}` as never} className={item}><FolderOpen className="h-4 w-4 text-slate-500" />{tt("jr_open_order", "Open order")}</Link>
      <button type="button" data-testid="to-customs-form" className={item} onClick={() => { setOpen(false); onCustoms(); }}><Landmark className="h-4 w-4 text-slate-500" />{tt("cf_send_menu", "Transfer to customs form")}</button>
      {onTransfer && <button type="button" className={item} onClick={() => { setOpen(false); onTransfer(o.id); }}><ArrowRightLeft className="h-4 w-4 text-slate-500" />{tt("jr_transfer", "Transfer")}</button>}
    </PopoverContent></Popover>;
}

/** Every step of one order with its own person, time and button, and beside it the order's messages. */
function OrderSteps({ lang, row, fresh, onSaved }: { lang: string; row: Row; fresh: Set<string>; onSaved: () => Promise<void> }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f), { o, stages, now } = row;
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const events = useMemo(() => orderEvents(o).sort((a, b) => b.at.localeCompare(a.at)), [o]);
  // a step can be taken back until its own office closed the work
  const marked = stages.filter((s) => s.done && (s.kind === "move" || s.kind === "customs") && o.progress?.[s.key] && !(s.key.startsWith("customs-") && o.office_tasks?.[s.key.slice(8)])).at(-1);
  const save = async (key: string, done: boolean) => {
    setBusy(true); setError("");
    try { await apiPost(`/api/erp/clearing-agent/customer-order/${o.id}/office-work`, { action: "progress", key, done, note: note.trim() || undefined }); setNote(""); await onSaved(); } catch (e: any) { setError(e?.message || tt("jr_not_saved", "This was not saved. Try again.")); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 p-4 text-start lg:grid-cols-[minmax(0,1fr)_340px]" data-testid="order-steps">
      <ol className="m-0 list-none p-0 text-xs">{stages.map((s, i) => {
        const w = stageWords(lang, s), cur = s === now, link = s.kind === "truck" || s.kind === "goods";
        return <li key={s.key} data-testid="step" className="relative flex gap-3 pb-4 last:pb-0">
          {i < stages.length - 1 && <span aria-hidden="true" className={`absolute start-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${s.done ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"}`} />}
          <span className={`z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ${s.done ? "bg-emerald-600 text-white" : cur ? "bg-blue-600 text-white ring-4 ring-blue-100 dark:ring-blue-950" : "border border-slate-300 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900"}`}>{s.done ? <Check className="h-4 w-4" strokeWidth={3} /> : <StageIcon s={s} />}</span>
          <div className="min-w-0 flex-1 pt-1">
            <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3"><b className="text-[13px]">{s.done ? w.done : w.title}</b><span className={s.done ? "text-slate-600 dark:text-slate-400" : cur ? "font-bold text-blue-700 dark:text-blue-300" : "text-slate-500"}>{s.done ? [clock(s.at), s.by].filter(Boolean).join(", ") : cur ? tt("jr_here", "Here now") : tt("jr_later", "Not started")}</span></p>
            {(s.from || s.to) && <p className="m-0 mt-0.5 text-slate-600 dark:text-slate-300">{between(s)}</p>}
            {(s.who || s.where) && s.kind !== "order" && <p className="m-0 mt-0.5 text-slate-600 dark:text-slate-400">{[s.who, s.where].filter(Boolean).join(", ")}</p>}
            {s.note && <p className="m-0 mt-0.5 font-semibold">{s.note}</p>}
            {cur && (link ? <Link href={`/dashboard/clearing-agent/customer-order?id=${o.id}` as never} className="mt-2 inline-flex h-9 items-center rounded-lg bg-blue-700 px-3 font-bold text-white hover:bg-blue-800">{w.act}</Link> : (
              <div className="mt-2 flex flex-wrap gap-2"><input aria-label={tt("jr_note", "Note")} placeholder={s.kind === "customs" ? tt("jr_note_customs", "Declaration or gate pass no. (optional)") : tt("jr_note", "Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} className="h-9 min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-900" />
                <button type="button" disabled={busy} onClick={() => void save(s.key, true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 font-bold text-white hover:bg-blue-800 disabled:opacity-50"><Check className="h-4 w-4" />{w.act}</button></div>))}
            {marked === s && <button type="button" disabled={busy} onClick={() => void save(s.key, false)} className="mt-1 font-bold text-slate-600 underline hover:text-slate-900 dark:text-slate-300">{tt("jr_undo", "Undo")}</button>}
          </div></li>;
      })}</ol>
      <aside className="self-start rounded-xl border border-slate-200 bg-white text-xs dark:border-slate-800 dark:bg-slate-900">
        <h4 className="m-0 border-b border-slate-200 px-3.5 py-2.5 text-xs font-bold dark:border-slate-800">{tt("jr_order_messages", "Messages of this order")}</h4>
        <ol className="m-0 max-h-[420px] list-none overflow-y-auto p-0">{events.map((e) => <li key={e.id} className={`border-b border-slate-100 px-3.5 py-2.5 last:border-0 dark:border-slate-800 ${fresh.has(e.id) ? "bg-emerald-50 dark:bg-emerald-950/40" : ""}`}><EventText lang={lang} e={e} /><span className="mt-0.5 block text-slate-600 dark:text-slate-400">{[clock(e.at), e.by].filter(Boolean).join(", ")}</span></li>)}</ol>
      </aside>
      {error && <p role="alert" className="m-0 text-xs font-bold text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}
