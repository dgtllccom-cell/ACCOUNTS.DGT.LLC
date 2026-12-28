"use client";

/** The parts of a transport entry form (BL, Truck, Air, Train) that choose from the masters: the way of the goods, the carrier and the truck. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, Flag, MapPin, Plus, Repeat, Trash2 } from "lucide-react";
import { SearchSelect } from "@/components/ui/search-select";
import { LocationPicker } from "@/features/location-master/components/location-picker";
import { listCountries } from "@/features/locations/location-api";
import { apiGet, apiPost } from "@/lib/api/client";
import type { Way } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";
import { newTransit, type EntryRoute, type Stop, type TransitStop } from "@/lib/shipping/entry-route";
import { cn } from "@/lib/utils";

const words = (lang: string) => (k: string, fb: string) => t(lang as never, k as never, fb);
export const entryLabel = "mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300";
export const entryInput = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

type Country = { id: string; name: string };
/** The countries of the Location Master; a country the entry knows only by name finds its record by that name. */
function useCountries(route: EntryRoute, onChange: (next: EntryRoute) => void) {
  const [list, setList] = useState<Country[]>([]);
  useEffect(() => { let live = true; void listCountries({ all: true }).then((x) => { if (live) setList(x as Country[]); }).catch(() => null); return () => { live = false; }; }, []);
  useEffect(() => {
    if (!list.length) return;
    const same = (a: string) => a.trim().toLowerCase().replace(/^uae$/, "united arab emirates"), find = (x: { countryId: string; country: string }) => (x.countryId || !x.country ? "" : list.find((c) => same(c.name) === same(x.country))?.id ?? "");
    const [a, b] = [find(route.loading), find(route.receiving)], mid = route.transit.map(find);
    if (a || b || mid.some(Boolean)) onChange({ loading: a ? { ...route.loading, countryId: a } : route.loading, receiving: b ? { ...route.receiving, countryId: b } : route.receiving, transit: route.transit.map((x, i) => (mid[i] ? { ...x, countryId: mid[i] } : x)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, route]);
  return list;
}

const DateBox = ({ label, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId?: string }) => (
  <label className="block min-w-0"><span className={entryLabel}>{label}</span><input type="date" data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} className={entryInput} /></label>
);

/** Loading, transit or direct, receiving: the same three questions as a Purchase Booking loading, with the places of the Location Master. */
export function EntryRouteFields({ lang, way, route, onChange, fromLabel, toLabel }: { lang: string; way: Way; route: EntryRoute; onChange: (next: EntryRoute) => void; fromLabel: string; toLabel: string }) {
  const _ = words(lang), countries = useCountries(route, onChange), on = route.transit.length > 0;
  const options = countries.map((c) => ({ value: c.id, label: c.name }));
  const nameOf = (id: string) => countries.find((c) => c.id === id)?.name ?? "";
  const stop = (k: "loading" | "receiving", patch: Partial<Stop>) => onChange({ ...route, [k]: { ...route[k], ...patch } });
  const mid = (i: number, patch: Partial<TransitStop>) => onChange({ ...route, transit: route.transit.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  const lastWay = route.transit.at(-1)?.onward ?? way;
  const country = (value: string, known: string, set: (id: string, name: string) => void) => (
    <SearchSelect label={`${_("com.country_lbl", "Country")} *`} value={value || (known ? `name:${known}` : "")} placeholder={_("com.select_country", "Select country...")}
      options={value || !known ? options : [{ value: `name:${known}`, label: known }, ...options]} onValueChange={(id) => { if (!id.startsWith("name:")) set(id, nameOf(id)); }} />
  );
  const box = "space-y-2.5 rounded-xl border p-3";
  return (
    <div className="space-y-1.5" data-testid="entry-route">
      <section className={cn(box, "border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20")} data-testid="route-loading">
        <h4 className="m-0 flex items-center gap-1.5 text-xs font-bold text-blue-800 dark:text-blue-300"><MapPin className="h-4 w-4" />{_("tent.loading", "Loading")}</h4>
        {country(route.loading.countryId, route.loading.country, (countryId, name) => stop("loading", { countryId, country: name, placeId: "", place: "" }))}
        <LocationPicker countryId={route.loading.countryId} transportMode={way} value={route.loading.placeId} valueName={route.loading.place} label={fromLabel} canonicalNames testId="route-from" onChange={(placeId, place) => stop("loading", { placeId, place })} onResolveName={(placeId, place) => stop("loading", { placeId, place })} />
        <DateBox label={_("tent.loading_date", "Loading Date")} value={route.loading.date} onChange={(date) => stop("loading", { date })} testId="route-loading-date" />
      </section>

      <Arrow />
      <section className={cn(box, "border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20")} data-testid="route-transit">
        <div className="flex items-center justify-between gap-2">
          <h4 className="m-0 flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300"><Repeat className="h-4 w-4" />{_("tent.transit_q", "Is there a transit on the way?")}</h4>
          <span role="group" className="flex shrink-0 rounded-lg border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {[true, false].map((v) => <button key={String(v)} type="button" aria-pressed={on === v} data-testid={v ? "transit-yes" : "transit-no"} onClick={() => { if (on !== v) onChange({ ...route, transit: v ? [newTransit(way === "by_sea" ? "by_road" : way)] : [] }); }}
              className={cn("rounded-md px-3 py-1 text-[11px] font-bold", on === v ? "bg-amber-600 text-white" : "text-slate-700 dark:text-slate-300")}>{v ? _("com.yes", "Yes") : _("com.no", "No")}</button>)}
          </span>
        </div>
        {route.transit.map((x, i) => (
          <div key={x.id} className="space-y-2.5 border-t border-amber-200 pt-2.5 dark:border-amber-900" data-testid="transit-stop">
            <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-slate-100"><span>{_("com.transit_country_n", "Transit country")} {i + 1}</span>
              <button type="button" aria-label={_("com.remove", "Remove")} title={_("com.remove", "Remove")} onClick={() => onChange({ ...route, transit: route.transit.filter((_x, n) => n !== i) })} className="grid h-7 w-7 place-items-center rounded-md text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-950"><Trash2 className="h-3.5 w-3.5" /></button></div>
            {country(x.countryId, x.country, (countryId, name) => mid(i, { countryId, country: name, entryId: "", entry: "", exitId: "", exit: "" }))}
            <LocationPicker countryId={x.countryId} transportMode={i ? route.transit[i - 1].onward : way} anyPortOrBorder value={x.entryId} valueName={x.entry} label={_("tent.entry_border", "Entry Border / Port")} canonicalNames onChange={(entryId, entry) => mid(i, { entryId, entry })} />
            <LocationPicker countryId={x.countryId} transportMode={x.onward} anyPortOrBorder value={x.exitId} valueName={x.exit} label={_("tent.exit_border", "Exit Border / Port")} canonicalNames onChange={(exitId, exit) => mid(i, { exitId, exit })} />
            <div className="grid grid-cols-2 gap-2">
              <DateBox label={_("tent.entry_date", "Entry Date")} value={x.entryDate} onChange={(entryDate) => mid(i, { entryDate })} />
              <DateBox label={_("tent.exit_date", "Exit Date")} value={x.exitDate} onChange={(exitDate) => mid(i, { exitDate })} />
            </div>
            <label className="block"><span className={entryLabel}>{_("com.onward_mode", "Onward Transport Mode")}</span>
              <select value={x.onward} onChange={(e) => mid(i, { onward: e.target.value as Way })} className={entryInput}>
                <option value="by_road">{_("com.opt_road_full", "By Road")}</option><option value="by_sea">{_("com.opt_sea_full", "By Sea")}</option><option value="by_air">{_("com.opt_air_full", "By Air")}</option><option value="by_rail">{_("com.opt_rail_full", "By Rail")}</option>
              </select></label>
          </div>
        ))}
        {on && <button type="button" onClick={() => onChange({ ...route, transit: [...route.transit, newTransit()] })} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-amber-400 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-950"><Plus className="h-3.5 w-3.5" />{_("com.add_transit_country", "Add another country")}</button>}
      </section>

      <Arrow />
      <section className={cn(box, "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20")} data-testid="route-receiving">
        <h4 className="m-0 flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300"><Flag className="h-4 w-4" />{_("tent.receiving", "Receiving")}</h4>
        {country(route.receiving.countryId, route.receiving.country, (countryId, name) => stop("receiving", { countryId, country: name, placeId: "", place: "" }))}
        <LocationPicker countryId={route.receiving.countryId} transportMode={lastWay} value={route.receiving.placeId} valueName={route.receiving.place} label={toLabel} canonicalNames testId="route-to" onChange={(placeId, place) => stop("receiving", { placeId, place })} onResolveName={(placeId, place) => stop("receiving", { placeId, place })} />
        <DateBox label={_("tent.receiving_date", "Receiving Date")} value={route.receiving.date} onChange={(date) => stop("receiving", { date })} testId="route-receiving-date" />
      </section>
    </div>
  );
}
const Arrow = () => <div aria-hidden="true" className="flex justify-center text-slate-400"><ArrowDown className="h-4 w-4" /></div>;

/** The way as it is read: loading, every transit country, receiving, one beside the other. */
export function EntryRouteStrip({ lang, route }: { lang: string; route: EntryRoute }) {
  const _ = words(lang), dash = "—";
  const cells = [
    { key: "l", tone: "border-t-blue-600", title: _("tent.loading", "Loading"), country: route.loading.country, lines: [route.loading.place], dates: [route.loading.date] },
    ...route.transit.map((x) => ({ key: x.id, tone: "border-t-amber-500", title: _("com.opt_transit", "Transit"), country: x.country, lines: [[x.entry, x.exit].filter(Boolean).join(" → ")], dates: [x.entryDate, x.exitDate] })),
    { key: "r", tone: "border-t-emerald-600", title: _("tent.receiving", "Receiving"), country: route.receiving.country, lines: [route.receiving.place], dates: [route.receiving.date] }
  ];
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(cells.length, 4)}, minmax(0, 1fr))` }} data-testid="entry-route-strip">
      {cells.map((c) => (
        <div key={c.key} className={cn("min-w-0 rounded-lg border border-t-[3px] border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950", c.tone)}>
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">{c.title}</span>
          <b className="block break-words text-[13px] text-slate-900 dark:text-slate-100">{c.country || dash}</b>
          <span className="block break-words text-slate-700 dark:text-slate-300">{c.lines.filter(Boolean).join(", ") || dash}</span>
          <bdi dir="ltr" className="block font-mono text-[11px] text-slate-600 dark:text-slate-400">{c.dates.filter(Boolean).join(" → ") || dash}</bdi>
        </div>
      ))}
    </div>
  );
}

/** The shipping line of a sea BL, from the Shipping Line master; "+ New" adds one to it. */
export function ShippingLineSelect({ lang, label, id, name, onChange }: { lang: string; label: string; id: string; name: string; onChange: (id: string, name: string) => void }) {
  const _ = words(lang), [lines, setLines] = useState<{ id: string; name: string }[]>([]), [failed, setFailed] = useState("");
  const load = useCallback(() => apiGet<{ shippingLines?: { id: string; name: string }[] }>("/api/erp/shipping-lines?limit=500&lang=en").then((r) => { setLines(r?.shippingLines ?? []); return r?.shippingLines ?? []; }).catch(() => []), []);
  useEffect(() => { void load(); }, [load]);
  const known = lines.find((l) => l.id === id) ?? lines.find((l) => l.name.trim().toLowerCase() === name.trim().toLowerCase() && name);
  const add = async (text: string) => {
    const wanted = text.trim(); if (wanted.length < 2) return;
    setFailed("");
    try { const made = await apiPost<{ shippingLineId: string }>("/api/erp/shipping-lines", { name: wanted, originalLanguage: lang }); await load(); onChange(made.shippingLineId, wanted); }
    // the name stays on this entry even when the master could not take it
    catch { onChange("", wanted); setFailed(_("tent.line_not_added", "The name is on this entry, but it could not be added to the master.")); }
  };
  return (
    <div data-testid="entry-shipping-line">
      <SearchSelect label={label} value={known?.id ?? (name ? `name:${name}` : "")} placeholder={_("om.pick", "Select…")} createButtonPlacement="inside" createLabel={_("om.new", "+ New")} onCreateWithSearch={add}
        options={[...(!known && name ? [{ value: `name:${name}`, label: name }] : []), ...lines.map((l) => ({ value: l.id, label: l.name }))]}
        onValueChange={(v) => { const l = lines.find((x) => x.id === v); onChange(l?.id ?? "", l?.name ?? (v ? name : "")); }} />
      {failed ? <p role="alert" className="m-0 mt-1 text-[11px] text-amber-800 dark:text-amber-300">{failed}</p> : null}
    </div>
  );
}

export type TruckPick = { number: string; driver?: string; phone?: string; company?: string; type?: string };
/** The truck, from the Truck master with its driver and company; a number that is not there may be written. */
export function TruckSelect({ lang, label, value, onChange }: { lang: string; label: string; value: string; onChange: (pick: TruckPick) => void }) {
  const _ = words(lang), [rows, setRows] = useState<Record<string, any>[]>([]);
  useEffect(() => { let live = true; void fetch("/api/erp/master-data/trucks?selectable=true&limit=250").then((r) => (r.ok ? r.json() : null)).then((j) => { if (live) setRows(j?.trucks ?? j?.data?.trucks ?? []); }).catch(() => null); return () => { live = false; }; }, []);
  const options = useMemo(() => {
    const list = rows.filter((x) => x.truck_number).map((x) => ({ value: String(x.truck_number), label: [x.truck_number, x.driver_name].filter(Boolean).join(" · "), keywords: [x.registration_number, x.transport_company, x.driver_mobile].filter(Boolean).join(" ") }));
    return value && !list.some((o) => o.value === value) ? [{ value, label: value }, ...list] : list;
  }, [rows, value]);
  return (
    <div data-testid="entry-truck">
      <SearchSelect label={label} value={value} options={options} placeholder={_("tent.truck_search", "Search truck no., driver…")} createButtonPlacement="inside" createLabel={_("tent.use_written", "Use this number")} onCreateWithSearch={(q) => onChange({ number: q.trim() })}
        onValueChange={(v) => { const x = rows.find((r) => String(r.truck_number) === v); onChange({ number: v, driver: x?.driver_name ?? undefined, phone: x?.driver_mobile ?? undefined, company: x?.transport_company ?? undefined, type: x?.truck_type ?? undefined }); }} />
    </div>
  );
}
