"use client";

/** The names of the customs numbers, country by country: which form uses them and on which way the goods come. A part of the Agent Entry Master Form. */
import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { DemoListBar, DemoTablePanel } from "@/components/design/demo-kit";
import { SearchSelect } from "@/components/ui/search-select";
import { apiGet } from "@/lib/api/client";
import { CUSTOMS_FORMS, type CustomsForm } from "@/lib/clearing/customs-entries";
import { NUMBER_WAYS, STARTING_NAMES, newNumberKey, type NumberName, type NumberWay } from "@/lib/clearing/customs-numbers";
import { t } from "@/lib/i18n/ui";

const EVERY = "*";
export function CustomsNamesMaster({ lang, names, mayChange, find, onChange }: { lang: string; names: NumberName[] | undefined; mayChange: boolean; find: string; onChange: (l: NumberName[]) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), all = names ?? STARTING_NAMES;
  const [country, setCountry] = useState("Pakistan"), [countries, setCountries] = useState<string[]>([]), [name, setName] = useState(""), [edit, setEdit] = useState(""), [error, setError] = useState("");
  useEffect(() => { let live = true; apiGet<any>("/api/erp/locations/countries?all=true").then((d) => { if (live) setCountries(((d.countries ?? []) as any[]).map((c) => String(c.name))); }).catch(() => null); return () => { live = false; }; }, []);
  const at = country === EVERY ? "" : country, mine = all.filter((x) => x.country === at), words = find.trim().toLowerCase(), shown = mine.filter((x) => !words || x.name.toLowerCase().includes(words));
  const withNames = useMemo(() => [...all.reduce((m, x) => m.set(x.country, (m.get(x.country) ?? 0) + 1), new Map<string, number>())].sort((a, b) => Number(!a[0]) - Number(!b[0]) || a[0].localeCompare(b[0])), [all]);
  const everyName = tt("cn_every_country", "Every other country"), put = (key: string, p: Partial<NumberName>) => onChange(all.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const save = () => {
    const text = name.replace(/\s+/g, " ").trim();
    if (!text) return setError(tt("em_need_name", "Write the name of the field."));
    if (mine.some((x) => x.key !== edit && x.name.toLowerCase() === text.toLowerCase())) return setError(tt("cn_name_twice", "This country already has this name."));
    onChange(edit ? all.map((x) => (x.key === edit ? { ...x, name: text } : x)) : [...all, { key: newNumberKey(), name: text, country: at, forms: [], ways: [] }]);
    setName(""); setEdit(""); setError("");
  };
  /** empty means all; the last tick cannot be taken away */
  const flip = <T extends string>(l: T[], every: readonly T[], v: T): T[] => { const now = l.length ? l : [...every], next = now.includes(v) ? now.filter((x) => x !== v) : [...now, v]; return !next.length ? now : next.length === every.length ? [] : next; };
  const ways: Record<NumberWay, string> = { by_road: tt("cn_border", "Border (road)"), by_sea: tt("cn_sea", "Sea port"), by_air: tt("cn_air", "Air"), by_rail: tt("cn_rail", "Train") };
  const short: Record<CustomsForm, string> = { import: tt("cn_import", "Import"), export: tt("cn_export", "Export"), down_transit: tt("cn_down", "Down Transit"), up_transit: tt("cn_up", "Up Transit") };
  const td = "border border-slate-200 px-2.5 py-2 dark:border-slate-700", th = `${td} font-bold`, forms = CUSTOMS_FORMS.map((f) => f.id);
  const tick = (on: boolean, label: string, press: () => void) => <><span hidden data-print-only="">{on ? "✓" : "—"}</span><input type="checkbox" aria-label={label} checked={on} disabled={!mayChange} onChange={press} className="h-4 w-4 accent-blue-700" /></>;
  return (
    <div className="space-y-3" data-testid="names-master">
      <div className="flex flex-wrap gap-2">{withNames.map(([c, n]) => <button key={c || EVERY} type="button" aria-pressed={at === c} onClick={() => { setCountry(c || EVERY); setEdit(""); setName(""); }} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${at === c ? "border-blue-800 bg-blue-800 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>{c || everyName} <span className="ms-1 font-mono">{n}</span></button>)}</div>
      <form data-testid="names-add" onSubmit={(e) => { e.preventDefault(); save(); }} className="grid items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-[minmax(200px,1fr)_minmax(200px,1.4fr)_auto] dark:border-slate-800 dark:bg-slate-900">
        <div data-testid="names-country"><SearchSelect label={tt("country_lbl", "Country")} value={country} options={[...new Set([...(at ? [at] : []), ...countries])].sort().map((c) => ({ value: c, label: c })).concat({ value: EVERY, label: everyName })} onValueChange={(v) => { if (v) { setCountry(v); setEdit(""); setName(""); setError(""); } }} /></div>
        {mayChange && <label><span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{tt("cn_new_name", "Name of the number")}</span><input data-testid="names-name" maxLength={60} value={name} placeholder={tt("cn_example", "For example EGM No.")} onChange={(e) => { setName(e.target.value); setError(""); }} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800" /></label>}
        {mayChange && <span className="flex gap-2"><button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white hover:bg-blue-800">{edit ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{edit ? tt("cn_change", "Change name") : tt("cn_add_name", "Add name")}</button>{edit && <button type="button" aria-label={tt("cancel", "Cancel")} onClick={() => { setEdit(""); setName(""); }} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 dark:border-slate-700"><X className="h-4 w-4" /></button>}</span>}
        {error && <p role="alert" className="m-0 font-bold text-rose-700 sm:col-span-3 dark:text-rose-300">{error}</p>}
      </form>
      <DemoTablePanel><DemoListBar title={at || everyName} count={mine.length} countLabel={tt("cn_names", "names")} />
        <div id="names-master-table" className="overflow-x-auto"><table data-no-cards className="w-full min-w-[820px] border-collapse"><thead>
          <tr className="bg-[#16314f] text-white"><th colSpan={2} className="border border-[#2b4a6d]" /><th colSpan={4} className="border border-[#2b4a6d] py-1.5 !text-center text-[11px] font-bold">{tt("cn_in_forms", "In which form")}</th><th colSpan={4} className="border border-[#2b4a6d] py-1.5 !text-center text-[11px] font-bold">{tt("cn_on_ways", "On which way")}</th><th colSpan={2} className="border border-[#2b4a6d]" /></tr>
          <tr className="bg-blue-50 text-indigo-950 dark:bg-slate-800 dark:text-slate-100"><th className={`${th} !text-center`}>#</th><th className={`${th} !text-start`}>{tt("name", "Name")}</th>{forms.map((f) => <th key={f} className={`${th} !text-center`}>{short[f]}</th>)}{NUMBER_WAYS.map((w) => <th key={w} className={`${th} !text-center`}>{ways[w]}</th>)}<th className={`${th} !text-center`} title={tt("cn_main_tip", "The number that must stand before the goods are cleared")}>{tt("cn_main", "Main number")}</th><th className={th}><span className="sr-only">{tt("actions_col", "Actions")}</span></th></tr></thead>
          <tbody>{shown.length ? shown.map((x, i) => <tr key={x.key} data-testid="names-row"><td className={`${td} text-center`}>{i + 1}</td><td className={`${td} font-bold`}>{x.name}</td>
            {forms.map((f) => <td key={f} className={`${td} text-center`}>{tick(!x.forms.length || x.forms.includes(f), `${x.name}: ${short[f]}`, () => put(x.key, { forms: flip(x.forms, forms, f) }))}</td>)}
            {NUMBER_WAYS.map((w) => <td key={w} className={`${td} text-center`}>{tick(!x.ways.length || x.ways.includes(w), `${x.name}: ${ways[w]}`, () => put(x.key, { ways: flip(x.ways, NUMBER_WAYS, w) }))}</td>)}
            <td className={`${td} text-center`}>{tick(Boolean(x.main), `${x.name}: ${tt("cn_main", "Main number")}`, () => put(x.key, { main: x.main ? undefined : true }))}</td>
            <td className={`${td} whitespace-nowrap text-center`}>{mayChange && <><button type="button" aria-label={`${tt("edit", "Edit")} ${x.name}`} onClick={() => { setEdit(x.key); setName(x.name); }} className="rounded p-1.5 text-blue-700 hover:bg-blue-50 dark:text-blue-300"><Pencil className="h-4 w-4" /></button><button type="button" aria-label={`${tt("remove", "Remove")} ${x.name}`} onClick={() => onChange(all.filter((y) => y.key !== x.key))} className="rounded p-1.5 text-rose-700 hover:bg-rose-50 dark:text-rose-300"><Trash2 className="h-4 w-4" /></button></>}</td></tr>)
            : <tr><td colSpan={12} className={`${td} py-6 text-center text-slate-600 dark:text-slate-400`}>{tt("cn_country_empty", "This country has no names yet. Write one above. Until then the names of Every other country are used.")}</td></tr>}</tbody>
        </table></div></DemoTablePanel>
    </div>
  );
}
