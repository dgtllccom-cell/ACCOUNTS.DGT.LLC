"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, FileDown, Plane, Send, Ship, Train, Truck } from "lucide-react";
import { DemoChip } from "@/components/design/demo-kit";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { JournalTable, LevelTabs, Tip, mono, soft, useLevel, type Head } from "@/features/clearing-agent/components/journal-table";
import { day } from "@/features/clearing-agent/components/order-cells";
import { OrderMenu } from "@/features/clearing-agent/components/order-menu";
import { OrderTrackingDesk } from "@/features/shipping/components/order-tracking-desk";
import { apiGet } from "@/lib/api/client";
import type { Way } from "@/lib/clearing/transport-plan";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { TRACK_WAYS, type TrackBoard, type TrackLine } from "@/lib/shipping/tracking-lines";
import type { Tone } from "@/lib/shipping/transport-entries";
import { TrackingPaper } from "./tracking-paper";
import { mainRef, nowWords, refPair, refRows, shortPlace, trackWord, wayWord } from "./tracking-words";

const REFRESH = 30_000;
const ICONS: Record<Way, typeof Ship> = { by_sea: Ship, by_road: Truck, by_air: Plane, by_rail: Train };
const DOTS: Record<Tone, string> = { red: "bg-rose-500", yellow: "bg-amber-400", done: "bg-emerald-500" }, INK: Record<Tone, string> = { red: "text-rose-700 dark:text-rose-300", yellow: "text-amber-800 dark:text-amber-300", done: "text-emerald-700 dark:text-emerald-300" };

/**
 * Tracking of the Shipping side in one table: customer orders and the BL, truck, air and train entries, with the place where each one is.
 * Business loadings are tracked on Purchase > Shipment Tracking and never come here.
 */
export function ShippingTrackingView({ initialId = "", initialWay = "", initialTone = "", initialQuery = "", withBills = false }: { initialId?: string; initialWay?: Way | ""; initialTone?: Tone | ""; initialQuery?: string; /** the page also sends received orders to the bill desks */ withBills?: boolean }) {
  const s = useErpScreen("trks"), lang = s.lang as string, tt = trackWord(lang), { levels, level, setLevel } = useLevel(useBranchUserContext().context);
  const [find, setFind] = useState(initialQuery), [q, setQ] = useState(initialQuery), [way, setWay] = useState<Way | "">(initialWay), [tone, setTone] = useState<Tone | "">(initialTone), [open, setOpen] = useState(initialId), [bills, setBills] = useState(false);
  const [data, setData] = useState<TrackBoard | null>(null), [failed, setFailed] = useState(""), turn = useRef(0);
  useEffect(() => { const wait = setTimeout(() => setQ(find.trim()), 300); return () => clearTimeout(wait); }, [find]);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    // an answer that comes after a newer question is thrown away
    try { const got = await apiGet<TrackBoard>(`/api/erp/tracking/list?${new URLSearchParams({ view: "board", domain: "shipping", q, mode: way, tone })}`); if (mine === turn.current) { setData(got); setFailed(""); } }
    catch (e) { if (mine === turn.current) setFailed((e instanceof Error && e.message) || trackWord(lang)("err_read", "The shipments could not be read. Press Refresh.")); }
  }, [q, way, tone, lang]);
  useEffect(() => { void load(); const again = () => { if (document.visibilityState === "visible") void load(); }, timer = setInterval(again, REFRESH); return () => clearInterval(timer); }, [load]);

  const rows = data?.rows ?? [], title = tt("title", "Shipment Tracking"), tones: Array<[Tone, string]> = [["red", tt("tone_red", "Not started")], ["yellow", tt("tone_yellow", "Running")], ["done", tt("tone_done", "Complete")]];
  const gE = tt("shipment", "Shipment"), gW = tt("route", "Route"), gN = tt("g_position", "Position");
  const heads: Head[] = [
    { group: gE, label: tt("number", "Number"), sub: tt("date", "Date") }, { group: gE, label: tt("customer", "Customer"), sub: tt("parties", "Exporter, Importer") }, ...(level === "branch" ? [{ group: gE, label: tt("branch", "Branch") }] : []),
    { group: gE, label: tt("way", "Way"), sub: tt("doc", "BL / Waybill") }, { group: gE, label: tt("vehicle", "Vessel / Truck / Flight"), sub: tt("vehicle_sub", "Container, Driver") },
    { group: gW, label: tt("from", "From"), sub: tt("departure", "Departure") }, { group: gW, label: tt("to", "To"), sub: tt("arrival", "Arrival") }, { group: gN, label: tt("now", "Where It Is Now"), sub: tt("time", "Time") }, { group: gN, label: tt("next", "Next Place") }
  ];
  const cells = (l: TrackLine) => {
    const r = mainRef(l, way), [vehicle, second] = r ? refPair(r) : ["", ""], more = l.refs.length - 1, now = nowWords(lang, l.now), party = l.customer || l.exporter, other = l.customer ? l.exporter || l.importer : l.importer;
    const facts = l.refs.length > 1 ? l.refs.map((x) => [wayWord(lang, x.way), <bdi key="r">{[x.doc, x.vessel, x.voyage, x.truck, x.driver, x.container].filter(Boolean).join(", ")}</bdi>] as [string, React.ReactNode]) : r ? refRows(lang, r) : [];
    return [
      <span key="n" className="block whitespace-nowrap"><b dir="ltr" className={`${mono} text-blue-800 dark:text-blue-300`}>{l.no}</b><span className={soft}>{day(l.date)}</span></span>,
      <span key="c" className="block"><Tip className={`font-bold ${party.length < 24 ? "whitespace-nowrap" : ""}`} title={party} rows={[[tt("customer", "Customer"), l.customer], [tt("exporter", "Exporter"), l.exporter], [tt("importer", "Importer"), l.importer], [tt("notify", "Notify Party"), l.notify], [tt("goods", "Goods"), l.goods], [tt("order_no", "Order No."), l.kind === "entry" ? l.orderNo : ""]]}>{party || "—"}</Tip>{other && other !== party && other.length < 26 && <span className={`${soft} whitespace-nowrap`}>{other}</span>}</span>,
      ...(level === "branch" ? [<b key="b">{l.branch || "—"}</b>] : []),
      <span key="w" className="block whitespace-nowrap"><Tip title={tt("way", "Way")} rows={l.ways.map((w, i) => [`${i + 1}`, wayWord(lang, w)] as [string, string])} className="!no-underline"><span className="flex gap-1.5 text-blue-700 dark:text-blue-300">{l.ways.map((w) => { const I = ICONS[w]; return <span key={w} role="img" aria-label={wayWord(lang, w)}><I className="h-3.5 w-3.5" /></span>; })}</span></Tip>{r?.doc && <span dir="ltr" className={`${soft} ${mono}`}>{r.doc}</span>}</span>,
      <span key="v" className="block whitespace-nowrap">{vehicle ? <Tip className="font-bold" title={tt("vehicle", "Vessel / Truck / Flight")} rows={facts}><bdi>{vehicle}</bdi>{more > 0 ? ` +${more}` : ""}</Tip> : "—"}{second && <span className={soft}><bdi>{second}</bdi></span>}</span>,
      <span key="f" className="block whitespace-nowrap"><Tip className="font-bold" title={tt("route", "Route")} rows={[[tt("from", "From"), l.from], ...l.via.map((v, i) => [`${tt("via", "Via")} ${i + 1}`, v] as [string, string]), [tt("to", "To"), l.to]]}>{shortPlace(l.from) || "—"}</Tip>{l.departure && <span className={soft}>{day(l.departure)}</span>}</span>,
      <span key="t" className="block whitespace-nowrap"><Tip className="font-bold" title={l.to} rows={[[tt("arrival", "Arrival"), day(l.arrival)], [tt("note", "Note"), l.late ? tt("late", "this date has passed") : ""]]}>{shortPlace(l.to) || "—"}</Tip>{l.arrival && <span className={l.late ? "block text-[10.5px] font-bold text-rose-700 dark:text-rose-300" : soft}>{day(l.arrival)}</span>}</span>,
      <span key="p" data-testid="now-cell" className="block whitespace-nowrap"><Tip className={`font-bold ${INK[l.tone]}`} title={tt("now", "Where It Is Now")} rows={now.rows}>{now.top}</Tip>{now.below && <span className={soft}>{now.below}</span>}</span>,
      <span key="x" className="block whitespace-nowrap">{l.next.place ? <><Tip className="font-semibold" title={tt("next", "Next Place")} rows={[[tt("place", "Place"), l.next.place], [tt("way", "Way"), l.next.way ? wayWord(lang, l.next.way) : ""]]}>{shortPlace(l.next.place)}</Tip>{l.next.way && <span className={soft}>{wayWord(lang, l.next.way)}</span>}</> : "—"}</span>
    ];
  };
  const csv = () => {
    const esc = (v: unknown) => { const x = String(v ?? ""); return `"${(/^[=+\-@\t]/.test(x) ? `'${x}` : x).replace(/"/g, '""')}"`; };
    const names = [tt("number", "Number"), tt("date", "Date"), tt("customer", "Customer"), tt("exporter", "Exporter"), tt("importer", "Importer"), tt("way", "Way"), tt("doc", "BL / Waybill"), tt("vehicle", "Vessel / Truck / Flight"), tt("from", "From"), tt("to", "To"), tt("departure", "Departure"), tt("arrival", "Arrival"), tt("now", "Where It Is Now"), tt("time", "Time"), tt("next", "Next Place")];
    const lines = rows.map((l) => [l.no, l.date, l.customer, l.exporter, l.importer, l.ways.map((w) => wayWord(lang, w)).join(" + "), l.refs.map((r) => r.doc).filter(Boolean).join(" + "), l.refs.map((r) => refPair(r).filter(Boolean).join(" / ")).filter(Boolean).join(" + "), l.from, l.to, l.departure, l.arrival, l.now.place || nowWords(lang, l.now).top, l.now.at, l.next.place]);
    // the mark at the start lets Excel read Urdu, Arabic, Persian and Pashto
    const url = URL.createObjectURL(new Blob(["\uFEFF" + [names, ...lines].map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
    a.href = url; a.download = `shipment-tracking-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const pickWay = (w: Way | "") => { setBills(false); setWay(w); }, box = "m-0 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
  return (
    <div dir={s.dir} data-no-hover-title data-testid="shipping-tracking" className="mx-auto max-w-[1680px] space-y-3 text-slate-900 dark:text-white">
      <ClearingBand lang={lang} title={title} icon={<Ship />} search={find} onSearch={setFind} searchPlaceholder={tt("find", "Search BL, vessel, container, truck, driver, airway bill, train...")} onRefresh={() => void load()} printId="shipping-tracking-table"
        menu={rows.length && !bills ? [{ key: "csv", label: tt("csv", "Save this list for Excel"), icon: <FileDown className="h-4 w-4" />, onSelect: csv }] : []}
        below={<>
          <DemoChip testId="way-all" on={!bills && !way} onClick={() => pickWay("")}>{tt("all", "All")} {data?.counts.all ?? ""}</DemoChip>
          {TRACK_WAYS.map((w) => { const I = ICONS[w]; return <DemoChip key={w} testId={`way-${w}`} on={!bills && way === w} onClick={() => pickWay(w)}><I className="h-3.5 w-3.5" />{wayWord(lang, w)} {data?.counts[w] ?? ""}</DemoChip>; })}
          {withBills && <DemoChip testId="way-bills" on={bills} onClick={() => setBills(!bills)}><Send className="h-3.5 w-3.5" />{tt("to_bills", "Send orders to bills")}</DemoChip>}
          {!bills && <span className="ms-auto flex flex-wrap items-center gap-1.5"><LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />{tones.map(([x, name]) => <DemoChip key={x} testId={`tone-${x}`} on={tone === x} onClick={() => setTone(tone === x ? "" : x)}><i className={`h-2 w-2 rounded-full ${DOTS[x]}`} />{name} {data?.tones[x] ?? ""}</DemoChip>)}</span>}
        </>} />
      {bills ? <OrderTrackingDesk search={find} /> : <>
        {failed && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{failed}</p>}
        {!data ? !failed && <p className={box}>{tt("reading", "Reading...")}</p> : !rows.length ? <p className={box}>{q || way || tone ? tt("no_match", "No shipment matches.") : tt("empty", "No shipment yet. Write a customer order, or a BL, truck, air or train entry, and it comes here.")}</p>
          : <JournalTable lang={lang} id="shipping-tracking-table" testId="track-row" title={title} heads={heads} rows={rows} keyOf={(l) => l.id} cells={cells} tone={(l) => l.tone} level={level} noBar onOpen={(l) => setOpen(l.id)}
              place={(l) => ({ country: l.country || tt("no_branch", "No branch"), branch: l.branch || tt("no_branch", "No branch") })} menu={(l) => <OrderMenu lang={lang} items={[{ label: tt("open", "Open"), icon: <Eye />, onSelect: () => setOpen(l.id) }]} />}
              foot={rows.length < data.total ? tt("first_n", "The first {n} of {m} shipments are shown. Search to find the others.").replace("{n}", String(rows.length)).replace("{m}", String(data.total)) : undefined} />}
      </>}
      {open && <TrackingPaper key={open} lang={lang} id={open} onClose={() => setOpen("")} onSaved={() => void load()} />}
    </div>
  );
}
