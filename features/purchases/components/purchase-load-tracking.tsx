"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Eye, FileText, Navigation, Plane, Ship, Train, Truck } from "lucide-react";
import { DemoChip, demoSelect } from "@/components/design/demo-kit";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { JournalTable, LevelTabs, Tip, soft, useLevel, type Head } from "@/features/clearing-agent/components/journal-table";
import { Facts, PaperView, SideCard, StepList } from "@/features/clearing-agent/components/paper-view";
import { apiGet, apiPatch } from "@/lib/api/client";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { t } from "@/lib/i18n/ui";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { KINDS, WAYS, carriedBy, countLines, joined, type TrackKind, type TrackLine, type TrackMessage, type TrackTone, type Way } from "@/lib/purchases/business-tracking";

type Detail = { line: TrackLine; messages: TrackMessage[]; lane: { id: string; next: string[] } | null };
const ICONS: Record<Way, typeof Ship> = { sea: Ship, road: Truck, air: Plane, rail: Train };
const TONES: Array<[TrackTone, string]> = [["red", "bg-rose-500"], ["yellow", "bg-amber-400"], ["done", "bg-emerald-500"]];
const API = "/api/erp/purchases/lane/tracking";
const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** A date as a date; a moment with its time. Numbers are the same in every language. */
export const when = (v: string) => {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** Names and dates in one line, each kept whole when the page is written from right to left. */
const row = (...parts: string[]) => parts.filter(Boolean).map((x) => `\u2068${x}\u2069`).join(", ");

/** All words of one load, for the list, the hover and the opened load. */
function useWords(lang: string) {
  const tt = (k: string, f: string) => t(lang as never, `trkb.${k}` as never, f);
  const kindOf = (l: TrackLine) => (l.source === "local_sale" ? tt("kind_local_sale", "Local Sale") : tt(`kind_${l.kind}`, l.kind));
  const placeNow = (l: TrackLine) => (l.now.place && l.now.leftFrom ? tt("left_from", "Left {place}").replace("{place}", `\u2068${l.now.place}\u2069`) : l.now.place);
  const known = (l: TrackLine) => (l.now.byDate ? tt("by_date", "From the departure date written on the loading. Nobody confirmed it yet.") : tt("not_live", "People enter these positions. There is no live GPS."));
  const amount = (l: TrackLine) => (l.qty ? `${qty(l.qty)} ${l.unit}`.trim() : "");
  const weight = (n: number) => (n ? `${qty(n)} KG` : "");
  const carrying = (l: TrackLine): Array<[string, string]> => [[tt("vessel", "Vessel"), l.vessel], [tt("voyage", "Voyage"), l.voyage], [tt("container", "Container"), l.container], [tt("bl", "BL No."), l.bl], [tt("seal", "Seal"), l.seal],
    ...(l.shift ? [[tt("truck", "Truck"), l.shift.truck], [tt("first_truck", "First truck"), l.truck]] as Array<[string, string]> : [[tt("truck", "Truck"), l.truck]] as Array<[string, string]>), [tt("driver", "Driver"), l.driver], [tt("mobile", "Driver mobile"), l.shift?.mobile || l.mobile],
    [tt("flight", "Flight"), l.flight], [tt("awb", "Airway bill"), l.awb], [tt("rail", "Train, wagon"), l.rail], [tt("carrier", "Carrier"), l.carrier]];
  const now = (l: TrackLine): Array<[string, string]> => [[tt("place", "Place"), placeNow(l)], [tt("time", "Time"), when(l.now.at)], [tt("by", "Entered by"), l.now.by], [tt("holder", "With"), l.lane?.holder ?? ""], [tt("part", "Received so far"), l.part ? `${qty(l.part.done)} / ${qty(l.part.of)}` : ""], [tt("source", "How it is known"), known(l)]];
  const nextStep = (l: TrackLine) => (!l.next.step ? "" : l.next.step === "way" ? tt("n_way", "Departure") : tt(`t_${l.next.step}`, l.next.step));
  return { tt, kindOf, placeNow, known, amount, weight, carrying, now, nextStep };
}

/**
 * Business tracking: every load of the business on one list, by vessel, truck, air and train, with the place it was last seen at.
 * Shipping's own entries are not here; a shipment the business handed over is, on the line of its load.
 */
export function PurchaseLoadTracking({ laneId, lang: langProp }: { laneId?: string; lang?: string }) {
  const s = useErpScreen("trkb", langProp), lang = s.lang, w = useWords(lang), { tt } = w, { levels, level, setLevel } = useLevel(useBranchUserContext().context);
  const [rows, setRows] = useState<TrackLine[]>([]), [cut, setCut] = useState(false), [failed, setFailed] = useState(false), [loading, setLoading] = useState(true), [find, setFind] = useState(""), [asked, setAsked] = useState(""), [turn, setTurn] = useState(0);
  const [way, setWay] = useState<Way | "">(""), [kind, setKind] = useState<TrackKind | "">(""), [tone, setTone] = useState<TrackTone | "">(""), [open, setOpen] = useState<{ line?: string; id?: string } | null>(laneId ? { id: laneId } : null);
  useEffect(() => { const wait = setTimeout(() => setAsked(find.trim()), 350); return () => clearTimeout(wait); }, [find]);
  useEffect(() => { if (laneId) setOpen({ id: laneId }); }, [laneId]);
  useEffect(() => {
    let live = true; setLoading(true);
    const params = new URLSearchParams({ lang }); if (asked) params.set("q", asked);
    apiGet<{ rows: TrackLine[]; cut: boolean }>(`${API}?${params}`).then((d) => { if (live) { setRows(d.rows ?? []); setCut(Boolean(d.cut)); setFailed(false); } }).catch(() => { if (live) setFailed(true); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [asked, lang, turn]);
  const refresh = useCallback(() => setTurn((n) => n + 1), []);

  // each group counts what the other choices leave
  const ofKind = rows.filter((r) => !kind || r.kind === kind), ofWay = rows.filter((r) => !way || r.way === way), ways = countLines(ofKind).ways, kinds = countLines(ofWay).kinds, both = ofKind.filter((r) => !way || r.way === way), tones = countLines(both).tones, shown = both.filter((r) => !tone || r.tone === tone);
  const gE = tt("g_entry", "Entry"), gW = tt("g_way", "Carried By"), gR = tt("g_route", "Route"), gN = tt("g_now", "Position");
  const heads: Head[] = [
    { group: gE, label: tt("h_no", "No."), sub: tt("h_date", "Date, Kind"), width: 118 }, { group: gE, label: tt("h_party", "Supplier or Customer"), sub: tt("h_goods", "Goods, Quantity"), width: 150 },
    { group: gW, label: tt("h_by", "Vessel or Truck"), sub: tt("h_by_sub", "Container or Driver"), width: 130 },
    { group: gR, label: tt("h_from", "From"), sub: tt("h_to", "To"), width: 130 }, { group: gR, label: tt("h_dep", "Departure"), sub: tt("h_eta", "Expected Arrival"), width: 92 },
    { group: gN, label: tt("h_now", "Where It Is Now"), sub: tt("h_now_sub", "Place, Time"), width: 160 }, { group: gN, label: tt("h_next", "Next Place"), sub: tt("h_next_sub", "Next Step"), width: 118 }];
  const words = { red: tt("tone_red", "Not started"), yellow: tt("tone_yellow", "Running"), done: tt("tone_done", "Complete") }, one = "line-clamp-1 break-words";
  const tab = (on: boolean) => `inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-bold ${on ? "bg-white text-indigo-950" : "text-white hover:bg-white/15"}`;

  return (
    <div dir={s.dir} data-testid="purchase-load-tracking" className="mx-auto max-w-[1680px] space-y-3 p-3">
      <ClearingBand lang={lang} title={tt("title", "Business Tracking")} icon={<Navigation />} search={find} onSearch={setFind} searchPlaceholder={tt("search", "Search bill, container, BL, vessel, truck, driver, party")} onRefresh={refresh} printId="business-tracking" below={<>
        <LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />
        <div role="tablist" aria-label={tt("ways", "Way of transport")} className="flex flex-wrap gap-0.5 rounded-[10px] bg-white/15 p-0.5">
          <button type="button" role="tab" data-testid="way-all" aria-selected={!way} onClick={() => setWay("")} className={tab(!way)}>{tt("way_all", "All")} {ways.all}</button>
          {WAYS.map((x) => { const Icon = ICONS[x]; return <button key={x} type="button" role="tab" data-testid={`way-${x}`} aria-selected={way === x} onClick={() => setWay(x)} className={tab(way === x)}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{tt(`way_${x}`, x)} {ways[x]}</button>; })}
        </div>
        <select data-testid="kind" value={kind} onChange={(e) => setKind(e.target.value as TrackKind | "")} aria-label={tt("kind", "Kind of business")} className={demoSelect}>
          <option value="">{tt("kind_all", "All business")} {ofWay.length}</option>{KINDS.map((x) => <option key={x} value={x}>{tt(`kind_${x}`, x)} {kinds[x]}</option>)}
        </select>
        <span className="ms-auto flex flex-wrap items-center gap-1.5">{TONES.map(([x, dot]) => <DemoChip key={x} testId={`tone-${x}`} on={tone === x} onClick={() => setTone(tone === x ? "" : x)}><i className={`h-2 w-2 rounded-full ${dot}`} />{words[x]} {tones[x]}</DemoChip>)}</span></>} />
      {failed && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{tt("err_read", "The loads could not be read. Press Refresh.")}</p>}
      {cut && !failed && <p role="status" className="m-0 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">{tt("cut", "Only the newest loads are shown. Search to find older ones.")}</p>}
      {!shown.length ? !failed && <p className="m-0 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">{loading ? tt("reading", "Reading the loads") : rows.length || asked ? tt("no_match", "No load matches.") : tt("empty", "No load yet. A load appears here when its loading is saved.")}</p>
        : <JournalTable lang={lang} id="business-tracking" testId="load-row" title={tt("title", "Business Tracking")} heads={heads} rows={shown} keyOf={(r) => r.id} level={level} noBar tone={(r) => r.tone} words={words} onOpen={(r) => setOpen({ line: r.id })} place={(r) => ({ country: r.country || r.branch || "-", branch: r.branch || r.country || "-" })}
          cells={(r) => { const [main, second] = carriedBy(r), Icon = r.way ? ICONS[r.way] : null; return [
            <div key="n"><button type="button" data-print-text dir="ltr" className="whitespace-nowrap font-mono text-[11px] font-bold text-blue-800 hover:underline dark:text-blue-300" onClick={(e) => { e.stopPropagation(); setOpen({ line: r.id }); }}>{r.no || "-"}</button><span className={`${soft} whitespace-nowrap`}>{when(r.date)} {w.kindOf(r)}</span></div>,
            <Tip key="p" title={r.no} rows={[[tt("party", "Supplier or customer"), r.party], [tt("goods", "Goods"), r.goods], [tt("qty", "Quantity"), w.amount(r)], [tt("gross", "Gross weight"), w.weight(r.gross)], [tt("net", "Net weight"), w.weight(r.net)], [tt("loading_no", "Loading No."), r.loadingNo], [tt("branch", "Branch"), joined(r.branch, r.country)]]}><b className={one}>{r.party || "—"}</b><span className={`${soft} ${one}`}>{row(r.goods, w.amount(r))}</span></Tip>,
            <Tip key="c" title={r.way ? tt(`way_${r.way}`, r.way) : undefined} rows={w.carrying(r)}><b className="flex items-center gap-1">{Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />}<bdi className={one}>{main || "—"}</bdi></b><span className={`${soft} ${one}`}><bdi>{second}</bdi></span></Tip>,
            <Tip key="r" rows={[[tt("h_from", "From"), r.from], ...r.stops.map((x): [string, string] => [tt("t_stop", "Stop on the way"), [x.place, when(x.date)].filter(Boolean).join(", ")]), [tt("h_to", "To"), r.to]]}><b className={one}>{r.from || "—"}</b><span className={`${soft} ${one}`}>{r.to || "—"}</span></Tip>,
            <span key="d" className="whitespace-nowrap"><bdi>{when(r.departure) || "—"}</bdi><span className={`${soft} ${r.late ? "!font-bold !text-rose-700 dark:!text-rose-300" : ""}`} title={r.late ? tt("late", "Expected date is over") : undefined}><bdi>{when(r.eta) || "—"}</bdi></span></span>,
            <Tip key="w" title={tt(`s_${r.now.step}`, r.now.step)} rows={w.now(r)}><b className={{ red: "text-rose-700 dark:text-rose-300", yellow: "text-amber-800 dark:text-amber-300", done: "text-emerald-700 dark:text-emerald-300" }[r.tone]}>{tt(`s_${r.now.step}`, r.now.step)}</b><span className={`${soft} ${one}`}>{row(w.placeNow(r), when(r.now.at))}</span></Tip>,
            <span key="x"><b className={one}>{r.next.place || "—"}</b><span className={`${soft} ${one}`}>{w.nextStep(r)}</span></span>]; }}
          menu={(r) => <button type="button" aria-label={t(lang as never, "common.view", "View")} className="grid h-7 w-7 place-items-center rounded-lg text-blue-800 hover:bg-slate-100 dark:text-blue-300 dark:hover:bg-slate-800" onClick={() => setOpen({ line: r.id })}><Eye className="h-4 w-4" /></button>} />}
      {open && <LoadView key={open.line ?? open.id} lang={lang} ask={open} onClose={() => setOpen(null)} onSaved={refresh} />}
    </div>
  );
}

/** One load: its route step by step, its messages, its own pages, and the next step for the one who is responsible for it. */
function LoadView({ lang, ask, onClose, onSaved }: { lang: string; ask: { line?: string; id?: string }; onClose: () => void; onSaved: () => void }) {
  const w = useWords(lang), { tt } = w, [data, setData] = useState<Detail | null>(null), [failed, setFailed] = useState(""), [said, setSaid] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), { line, id } = ask;
  const read = useCallback(() => apiGet<Detail>(`${API}?${new URLSearchParams(line ? { line } : { id: id ?? "" })}`).then((d) => { setData(d); setFailed(""); }).catch(() => setFailed(tt("err_read", "The loads could not be read. Press Refresh."))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [line, id, lang]);
  useEffect(() => { void read(); }, [read]);
  const laneWord = (x: string) => t(lang as never, `plane.st_${x}` as never, x.replace(/_/g, " "));
  const messageWord = (m: TrackMessage) => (/^(lane_|store_move$|received$|loaded_entry$)/.test(m.type) ? tt(`m_${m.type}`, m.type) : t(lang as never, `shtrk.ev_${m.type}` as never, m.type.replace(/_/g, " ")));
  // the lane's own route saves the step; it checks the right to do so again and writes the message
  async function step(to: string) {
    if (!data?.lane || busy) return;
    setBusy(true); setSaid(""); setFailed("");
    try { await apiPatch(`/api/erp/purchases/lane/${data.lane.id}`, { action: "status", to, note: note.trim() || null }); setNote(""); await read(); setSaid(tt("saved", "Saved.")); onSaved(); }
    catch (e) { setFailed([tt("err_save", "The step was not saved. Try again."), e instanceof Error ? e.message : ""].filter(Boolean).join(" ")); }
    finally { setBusy(false); }
  }
  const l = data?.line, words = { red: tt("tone_red", "Not started"), yellow: tt("tone_yellow", "Running"), done: tt("tone_done", "Complete") };
  return (
    <PaperView lang={lang} testId="load-view" title={l ? l.no : tt("title", "Business Tracking")} onClose={onClose} sub={l && [w.kindOf(l), l.party].filter(Boolean).join(", ")} chip={l && <span data-testid="load-tone" className="whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-bold text-blue-900">{words[l.tone]}</span>}
      actions={(l?.links ?? []).map((x) => ({ key: x.key, label: tt(`l_${x.key}`, x.key), icon: <FileText />, onSelect: () => window.location.assign(x.href) }))}>
      {failed && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{failed}</p>}
      {said && <p role="status" className="m-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{said}</p>}
      {!l ? !failed && <p className="m-0 rounded-2xl bg-white p-8 text-center text-xs dark:bg-slate-900">{tt("reading", "Reading the loads")}</p> : <>
        <SideCard title={tt("h_now", "Where It Is Now")}>
          <p data-testid="now" className="m-0 text-base font-bold">{tt(`s_${l.now.step}`, l.now.step)}</p>
          <p className="m-0 mt-1 text-[13px] font-semibold">{row(w.placeNow(l), when(l.now.at), l.now.by)}</p>
          <p className="m-0 mt-2 text-slate-600 dark:text-slate-400">{w.known(l)}</p>
          {data!.lane && data!.lane.next.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <b>{tt("set_step", "Set the next step")}</b>
            <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} aria-label={tt("note", "Note (optional)")} placeholder={tt("note", "Note (optional)")} className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900" />
            {data!.lane.next.map((x) => <button key={x} type="button" data-testid={`step-${x}`} disabled={busy} onClick={() => void step(x)} className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">{laneWord(x)}</button>)}
          </div>}
        </SideCard>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <SideCard title={tt("route", "Route of the load")}><StepList steps={l.steps.map((x, i) => ({ key: `${x.key}-${i}`, title: tt(`t_${x.key}`, x.key), state: x.state, who: row(x.place, x.by), at: x.state === "later" && x.at ? tt("expected", "Expected {date}").replace("{date}", when(x.at)) : when(x.at), note: x.state !== "now" ? undefined : x.key === "handed" ? tt("s_waiting", "Waiting to be accepted") : x.key === "loaded" ? tt("s_loaded", "Loaded, not left yet") : undefined }))} /></SideCard>
          <SideCard title={tt("facts", "The load")}><Facts rows={[[tt("goods", "Goods"), [l.goods, w.amount(l)].filter(Boolean).join(", ")], [tt("loading_no", "Loading No."), l.loadingNo], [tt("shipment_no", "Shipment No."), l.shipmentNo], ...w.carrying(l), [tt("gross", "Gross weight"), w.weight(l.gross)], [tt("net", "Net weight"), w.weight(l.net)], [tt("holder", "With"), l.lane?.holder ?? ""], [tt("part", "Received so far"), l.part ? `${qty(l.part.done)} / ${qty(l.part.of)}` : ""], [tt("branch", "Branch"), joined(l.branch, l.country)]]} /></SideCard>
        </div>
        <SideCard title={tt("messages", "Messages")}>{data!.messages.length === 0 ? <p className="m-0">{tt("no_messages", "No message yet.")}</p> : <ul className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800" data-testid="messages">{data!.messages.map((m, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
          <b>{messageWord(m)}</b>{m.to && m.from !== m.to && <span>{[m.from, m.to].filter(Boolean).map(laneWord).join(lang === "en" ? " → " : " ← ")}</span>}{m.place && <span>{m.place}</span>}{m.note && <span className="font-semibold">{m.note}</span>}<span className="ms-auto text-slate-600 dark:text-slate-400">{row(m.by, when(m.at))}</span></li>)}</ul>}</SideCard>
        {l.links.length > 0 && <SideCard title={tt("pages", "Its own pages")}><div className="flex flex-wrap gap-2">{l.links.map((x) => <Link key={x.key} href={x.href as never} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 px-3 text-xs font-bold text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-slate-800">{tt(`l_${x.key}`, x.key)}<ArrowUpRight className="h-3.5 w-3.5" /></Link>)}</div></SideCard>}
      </>}
    </PaperView>
  );
}
