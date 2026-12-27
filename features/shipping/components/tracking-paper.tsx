"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileText, FolderOpen, MapPin, Printer } from "lucide-react";
import { clock, day } from "@/features/clearing-agent/components/order-cells";
import { EventText, stageWords } from "@/features/clearing-agent/components/order-stage-words";
import { Facts, PaperView, SideCard, StepList, type PaperAction, type PaperStep } from "@/features/clearing-agent/components/paper-view";
import { apiGet, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import type { TrackDetail } from "@/lib/services/shipping-tracking-service";
import { entryPage, type TrackStep } from "@/lib/shipping/tracking-lines";
import type { TrackingEventCode } from "@/lib/types/shipment-tracking";
import { eventWord, nowWords, refRows, stepWord, trackWord, wayWord } from "./tracking-words";

const ALL_WAYS: TrackingEventCode[] = ["booking_confirmed", "loaded", "vessel_departed", "transshipment", "arrived", "discharged", "closed"], SEA: TrackingEventCode[] = ["booking_confirmed", "empty_picked_up", "gate_in", "loaded", "vessel_departed", "transshipment", "arrived", "discharged", "gate_out", "empty_returned", "closed"];
/** now, in the form a date-time field reads: local time without a zone */
const localNow = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const field = "mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white";

/** One shipment opened from the tracking table: where it is, its way step by step, who wrote what and when, and a new position. */
export function TrackingPaper({ lang, id, onClose, onSaved }: { lang: string; id: string; onClose: () => void; onSaved: () => void }) {
  const tt = trackWord(lang), router = useRouter(), [data, setData] = useState<TrackDetail | null>(null), [failed, setFailed] = useState("");
  const load = useCallback(async () => {
    try { setData(await apiGet<TrackDetail>(`/api/erp/tracking/${encodeURIComponent(id)}?view=board&domain=shipping`)); setFailed(""); }
    catch (e) { setFailed((e instanceof Error && e.message) || t(lang as never, "trks.err_open" as never, "This shipment could not be opened. Try again.")); }
  }, [id, lang]);
  useEffect(() => { void load(); }, [load]);

  const l = data?.line, now = l && nowWords(lang, l.now), title = tt("title", "Shipment Tracking");
  const words = (s: TrackStep): PaperStep => {
    const w = s.stage && stageWords(lang, s.stage), route = s.stage?.kind === "move" ? [s.stage.from, s.stage.to].filter(Boolean).join(" → ") : "";
    return { key: s.key, state: s.state, title: w ? (s.state === "done" ? w.done : w.title) : stepWord(lang, s.step!), who: [route || (s.step ? s.place : ""), s.state === "done" ? s.by : s.stage && s.stage.kind !== "move" ? [s.stage.who, s.stage.where].filter(Boolean).join(", ") : s.stage?.who].filter(Boolean).join(", "), at: s.at ? clock(s.at) : undefined, note: s.stage?.note };
  };
  const print = async () => { const { printDomFragmentViaModal } = await import("@/lib/reports/print-dom-fragment"); if (!printDomFragmentViaModal("tracking-paper-body", `${title} ${l?.no ?? ""}`, { lang: lang as never })) window.print(); };
  const actions: PaperAction[] = !l ? [] : [
    { key: "print", label: tt("print", "Print / PDF"), icon: <Printer />, onSelect: () => void print() },
    ...(l.kind === "order" ? [{ key: "order", label: tt("open_order", "Open the order"), icon: <FolderOpen />, onSelect: () => router.push(`/dashboard/clearing-agent/customer-order?id=${l.id}` as never) }] : []),
    ...l.refs.filter((r) => r.entryId).map((r) => ({ key: `entry-${r.entryId}`, label: tt("open_entry", "Open the entry {no}").replace("{no}", r.doc), icon: <FileText />, onSelect: () => router.push(`${entryPage(r.way)}?q=${encodeURIComponent(r.doc)}` as never) }))
  ];
  return (
    <PaperView lang={lang} testId="tracking-paper" title={title} sub={l && <><span dir="ltr">{l.no}</span>{l.customer || l.exporter ? `, ${l.customer || l.exporter}` : ""}</>} actions={actions} onClose={onClose}>
      {failed && <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{failed}</p>}
      {!data && !failed && <p className="m-0 p-8 text-center text-xs">{tt("reading", "Reading...")}</p>}
      {data && l && now && (
        <div id="tracking-paper-body" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <SideCard title={tt("now", "Where It Is Now")} right={<span className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">{l.ways.map((w) => wayWord(lang, w)).join(", ")}</span>}>
              <p className="m-0 flex items-start gap-2 text-base font-bold" data-testid="track-now"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-blue-700 dark:text-blue-300" /><span>{l.now.kind === "position" || l.now.kind === "mark" ? l.now.place || now.top : now.top}<span className="mt-0.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">{[now.below, l.now.by].filter(Boolean).join(", ")}</span></span></p>
              {l.next.place && <p className="m-0 mt-3 border-t border-slate-100 pt-3 dark:border-slate-800"><span className="text-slate-600 dark:text-slate-400">{tt("next", "Next Place")}: </span><b>{l.next.place}</b></p>}
              <p className="m-0 mt-3 text-[11px] text-slate-600 dark:text-slate-400">{tt("not_live_long", "Places are written by our people after news from the carrier, the port or the driver. This is not a live signal.")}</p>
            </SideCard>
            <SideCard title={tt("route", "Route")}><StepList steps={data.steps.map(words)} /></SideCard>
            <SideCard title={tt("messages", "Messages")}>
              <ol className="m-0 list-none space-y-3 p-0" data-testid="track-messages">{data.messages.map((m) => (
                <li key={m.id}>{m.event ? <EventText lang={lang} e={m.event} /> : m.position ? <><b>{[eventWord(lang, m.position.code), m.position.place].filter(Boolean).join(", ")}</b>{m.position.note && <span className="block">{m.position.note}</span>}{m.position.eta && <span className="block">{tt("new_arrival", "New arrival date")}: {day(m.position.eta)}</span>}</> : <b>{tt("entry_written", "Entry written")}</b>}
                  <span className="mt-0.5 block text-slate-600 dark:text-slate-400">{[clock(m.at), m.by].filter(Boolean).join(", ")}</span></li>))}</ol>
            </SideCard>
          </div>
          <div className="space-y-4">
            {data.canWrite && <PositionForm key={data.messages.length} lang={lang} id={l.id} sea={l.ways.includes("by_sea")} started={l.tone !== "red"} onSaved={async () => { await load(); onSaved(); }} />}
            <SideCard title={tt("shipment", "Shipment")}><Facts rows={[[tt("customer", "Customer"), l.customer], [tt("exporter", "Exporter"), l.exporter], [tt("importer", "Importer"), l.importer], [tt("notify", "Notify Party"), l.notify], [tt("goods", "Goods"), l.goods], [tt("from", "From"), l.from], [tt("to", "To"), l.to], [tt("departure", "Departure"), day(l.departure)], [tt("arrival", "Arrival"), l.arrival && <span className={l.late ? "text-rose-700 dark:text-rose-300" : ""}>{day(l.arrival)}{l.late ? `, ${tt("late", "this date has passed")}` : ""}</span>], [tt("branch", "Branch"), l.branch]]} /></SideCard>
            {l.refs.map((r, i) => <SideCard key={i} title={wayWord(lang, r.way)}><Facts rows={refRows(lang, r)} /></SideCard>)}
          </div>
        </div>
      )}
    </PaperView>
  );
}

function PositionForm({ lang, id, sea, started, onSaved }: { lang: string; id: string; sea: boolean; started: boolean; onSaved: () => Promise<void> }) {
  const tt = trackWord(lang), [f, setF] = useState({ code: (started ? "transshipment" : "loaded") as TrackingEventCode, place: "", at: localNow(), note: "", eta: "" }), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!f.place.trim()) return setError(tt("err_place", "Write the place."));
    const at = new Date(f.at);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 60_000) return setError(tt("err_time", "The time cannot be in the future."));
    setBusy(true); setError("");
    try { await apiPost(`/api/erp/tracking/${encodeURIComponent(id)}/events`, { position: { code: f.code, place: f.place.trim(), at: at.toISOString(), note: f.note.trim(), eta: f.eta } }); await onSaved(); }
    catch (x) { setError((x instanceof Error && x.message) || tt("err_save", "The position was not saved. Try again.")); } finally { setBusy(false); }
  };
  return (
    <div data-print-exclude className="print:hidden"><SideCard title={tt("write", "Write New Position")}>
      <form onSubmit={save} className="space-y-3" data-testid="position-form">
        <label className="block font-semibold">{tt("what", "What happened")}<select value={f.code} onChange={(e) => setF({ ...f, code: e.target.value as TrackingEventCode })} className={field}>{(sea ? SEA : ALL_WAYS).map((c) => <option key={c} value={c}>{eventWord(lang, c)}</option>)}</select></label>
        <label className="block font-semibold">{tt("place", "Place")}<input value={f.place} maxLength={200} onChange={(e) => setF({ ...f, place: e.target.value })} className={field} aria-invalid={Boolean(error) && !f.place.trim()} /></label>
        <label className="block font-semibold">{tt("time", "Time")}<input type="datetime-local" value={f.at} max={localNow()} onChange={(e) => setF({ ...f, at: e.target.value })} className={field} /></label>
        <label className="block font-semibold">{tt("new_arrival", "New arrival date")} <span className="font-normal text-slate-600 dark:text-slate-400">({tt("if_changed", "only if it changed")})</span><input type="date" value={f.eta} onChange={(e) => setF({ ...f, eta: e.target.value })} className={field} /></label>
        <label className="block font-semibold">{tt("note", "Note")}<textarea value={f.note} maxLength={1000} rows={2} onChange={(e) => setF({ ...f, note: e.target.value })} className={`${field} h-auto py-2`} /></label>
        {error && <p role="alert" className="m-0 font-bold text-rose-700 dark:text-rose-300">{error}</p>}
        <button type="submit" disabled={busy} className="h-10 w-full rounded-lg bg-blue-700 px-3 font-bold text-white hover:bg-blue-800 disabled:opacity-60">{busy ? tt("saving", "Saving...") : tt("save", "Save Position")}</button>
      </form>
    </SideCard></div>
  );
}
