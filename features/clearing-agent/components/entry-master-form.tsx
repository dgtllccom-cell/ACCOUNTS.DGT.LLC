"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ListChecks, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { DemoListBar, DemoTablePanel, demoTabClass } from "@/components/design/demo-kit";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { customsFormName } from "@/features/clearing-agent/components/customs-form-select";
import { CustomsNamesMaster } from "@/features/clearing-agent/components/customs-names-master";
import { apiGet, apiPut } from "@/lib/api/client";
import { CUSTOMS_FORMS, ENTRY_FIELDS, type CustomsForm, type EntryField } from "@/lib/clearing/customs-entries";
import type { EntrySetup, FieldRule, OwnField } from "@/lib/clearing/entry-fields";
import { t } from "@/lib/i18n/ui";

const BLANK = { key: "", name: "", type: "text" as EntryField["type"], group: "declaration" as EntryField["group"], must: false };

/** The Agent Entry Master Form: which fields every customs form has. Set once by the Super Admin; the four forms follow by themselves. */
export function EntryMasterForm({ lang }: { lang: string }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f);
  const [form, setForm] = useState<CustomsForm>("import"), [part, setPart] = useState<"numbers" | "fields">("numbers"), [setup, setSetup] = useState<EntrySetup | null>(null), [saved, setSaved] = useState(""), [mayChange, setMay] = useState(false), [find, setFind] = useState("");
  const [draft, setDraft] = useState(BLANK), [also, setAlso] = useState<CustomsForm[]>([]), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const load = async () => { try { const d = await apiGet<{ setup: EntrySetup; canChange: boolean }>("/api/erp/clearing-agent/entry-fields"); setSetup(d.setup ?? {}); setSaved(JSON.stringify(d.setup ?? {})); setMay(d.canChange); } catch (e: any) { /* what was read before stays: an empty form that is saved would drop every own field */ setSetup((s) => s ?? {}); setNote({ ok: false, text: e?.message || tt("em_failed", "The fields could not be read. Press Refresh.") }); } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  const now = setup?.[form] ?? {}, own = now.own ?? [], changed = setup !== null && JSON.stringify(setup) !== saved;
  const put = (id: CustomsForm, next: { rules?: Record<string, FieldRule>; own?: OwnField[] }) => { setNote(null); setSetup((s) => ({ ...s, [id]: { ...s?.[id], ...next } })); };
  const rule = (f: EntryField, next: FieldRule) => put(form, { rules: { ...now.rules, [f.key]: { ...now.rules?.[f.key], ...next } } });
  const groups: Array<[EntryField["group"], string]> = [["declaration", tt("ce_group_declaration", "Declaration")], ["way", form === "import" ? tt("ce_group_arrival", "Arrival and Release") : form === "export" ? tt("ce_group_exit", "Shipment and Exit") : tt("ce_group_transit", "Entry and Exit of the Country")], ["charges", tt("ce_group_charges", "Duty and Charges")]];
  const types: Record<EntryField["type"], string> = { text: tt("em_text", "Text"), date: tt("em_date", "Date"), number: tt("em_number", "Number") };
  const add = () => {
    const name = draft.name.replace(/\s+/g, " ").trim(), type = draft.group === "charges" ? "number" : draft.type;
    if (!name) { setNote({ ok: false, text: tt("em_need_name", "Write the name of the field.") }); return; }
    const taken = (id: CustomsForm) => [...ENTRY_FIELDS[id].map((f) => tt(f.word, f.name)), ...(setup?.[id]?.own ?? []).filter((x) => x.key !== draft.key).map((x) => x.name)].some((n) => n.toLowerCase() === name.toLowerCase());
    if (taken(form)) { setNote({ ok: false, text: tt("em_taken", "This form already has a field with this name.") }); return; }
    const key = draft.key || `x_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, field: OwnField = { key, name, type, group: draft.group, ...(draft.must ? { must: true } : {}) };
    setNote(null);
    setSetup((s) => { const next = { ...s }; for (const id of draft.key ? [form] : [form, ...also.filter((x) => x !== form && !taken(x))]) { const l = next[id]?.own ?? []; next[id] = { ...next[id], own: l.some((x) => x.key === key) ? l.map((x) => (x.key === key ? field : x)) : [...l, field] }; } return next; });
    setDraft({ ...BLANK, group: draft.group });
  };
  const save = async () => {
    if (draft.name.trim()) { setNote({ ok: false, text: tt("em_not_added", "A field is written but not added. Press Add Field first.") }); return; }
    setBusy(true);
    try { const d = await apiPut<{ setup: EntrySetup }>("/api/erp/clearing-agent/entry-fields", { setup, before: JSON.parse(saved || "{}") }); setSetup(d.setup); setSaved(JSON.stringify(d.setup)); setNote({ ok: true, text: tt("em_saved", "Saved. The four customs forms now have these fields.") }); } catch (e: any) { setNote({ ok: false, text: e?.status === 409 ? tt("em_changed", "Another user changed these fields in the meantime. Press Refresh, then make your change again.") : e?.message || tt("jr_not_saved", "This was not saved. Try again.") }); } finally { setBusy(false); }
  };
  const words = find.trim().toLowerCase(), hit = (n: string) => !words || n.toLowerCase().includes(words);
  const td = "border border-slate-200 px-3 py-2.5 dark:border-slate-700", box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800", cap = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300", btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold disabled:opacity-50";
  const check = (label: string, on: boolean, set: (v: boolean) => void, id: string) => <><span hidden data-print-only="">{on ? "✓" : "—"}</span><input type="checkbox" data-testid={id} aria-label={label} checked={on} disabled={!mayChange} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-blue-700" /></>;
  let n = 0;
  return (
    <div data-no-hover-title className="space-y-3 text-xs text-slate-900 dark:text-white" data-testid="entry-master">
      <ClearingBand lang={lang} title={tt("em_title", "Agent Entry Master Form")} icon={<ListChecks />} search={find} onSearch={setFind} searchPlaceholder={tt("em_find", "Search a field")} onRefresh={() => void load()} printId={part === "numbers" ? "names-master-table" : "entry-master-table"}
        below={<nav aria-label={tt("ce_forms", "Customs forms")} className="flex gap-1 overflow-x-auto"><button type="button" data-testid="em-numbers" aria-pressed={part === "numbers"} onClick={() => setPart("numbers")} className={`${demoTabClass(part === "numbers")} shrink-0`}>{tt("cn_master_tab", "Customs numbers by country")}</button>{CUSTOMS_FORMS.map((f) => <button key={f.id} type="button" aria-pressed={part === "fields" && f.id === form} onClick={() => { setPart("fields"); setForm(f.id); setDraft(BLANK); }} className={`${demoTabClass(part === "fields" && f.id === form)} shrink-0`}>{tt("cn_fields_of", "Fields")}: {customsFormName(lang, f.id)}</button>)}</nav>}>
        {mayChange && <button type="button" data-testid="em-save" disabled={!changed || busy} onClick={() => void save()} className={`${btn} bg-white text-blue-900`}><Save className="h-4 w-4" />{tt("save", "Save")}</button>}
      </ClearingBand>
      {note && <p role={note.ok ? "status" : "alert"} className={`m-0 flex items-center gap-2 rounded-xl border px-4 py-2.5 font-bold ${note.ok ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"}`}>{note.ok && <CheckCircle2 className="h-4 w-4" />}{note.text}</p>}
      {setup && !mayChange && <p className="m-0 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">{tt("em_only_super", "Only the Super Admin can change these fields.")}</p>}
      {setup && part === "numbers" && <CustomsNamesMaster lang={lang} names={setup.names} mayChange={mayChange} find={find} onChange={(names) => { setNote(null); setSetup((s) => ({ ...s, names })); }} />}
      {part === "fields" && mayChange && <form data-testid="em-add" onSubmit={(e) => { e.preventDefault(); add(); }} className="grid items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(180px,2fr)_minmax(150px,1fr)_120px_110px_auto] dark:border-slate-800 dark:bg-slate-900">
        <label><span className={cap}>{tt("em_name", "Name of the field")} *</span><input data-testid="em-name" value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={box} /></label>
        <label><span className={cap}>{tt("em_part", "Part of the form")}</span><select data-testid="em-group" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value as EntryField["group"] })} className={box}>{groups.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span className={cap}>{tt("em_kind", "Kind")}</span><select disabled={draft.group === "charges"} value={draft.group === "charges" ? "number" : draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as EntryField["type"] })} className={`${box} disabled:opacity-60`}>{(Object.keys(types) as EntryField["type"][]).map((x) => <option key={x} value={x}>{types[x]}</option>)}</select></label>
        <label className="flex h-9 items-center gap-2 font-semibold"><input type="checkbox" checked={draft.must} onChange={(e) => setDraft({ ...draft, must: e.target.checked })} className="h-4 w-4 accent-blue-700" />{tt("em_must", "Mandatory")}</label>
        <span className="flex gap-2"><button type="submit" className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}>{draft.key ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{draft.key ? tt("em_change", "Change Field") : tt("em_add", "Add Field")}</button>{draft.key && <button type="button" aria-label={tt("cancel", "Cancel")} onClick={() => setDraft(BLANK)} className={`${btn} border border-slate-300 dark:border-slate-700`}><X className="h-4 w-4" /></button>}</span>
        {!draft.key && <fieldset className="m-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-0 p-0 sm:col-span-2 lg:col-span-5"><legend className="float-start me-3 p-0 font-semibold text-slate-600 dark:text-slate-300">{tt("em_also", "Add it also to")}</legend>{CUSTOMS_FORMS.filter((f) => f.id !== form).map((f) => <label key={f.id} className="flex items-center gap-1.5"><input type="checkbox" checked={also.includes(f.id)} onChange={(e) => setAlso(e.target.checked ? [...also, f.id] : also.filter((x) => x !== f.id))} className="h-4 w-4 accent-blue-700" />{customsFormName(lang, f.id)}</label>)}</fieldset>}
      </form>}
      {setup && part === "fields" && <DemoTablePanel><DemoListBar title={customsFormName(lang, form)} count={ENTRY_FIELDS[form].filter((f) => !now.rules?.[f.key]?.off).length + own.length} countLabel={tt("em_fields", "fields")} />
        <div id="entry-master-table" className="overflow-x-auto"><table data-no-cards className="w-full border-collapse"><thead><tr className="bg-blue-50 text-indigo-950 dark:bg-slate-800 dark:text-slate-100">{["#", tt("em_field", "Field"), tt("em_kind", "Kind"), tt("em_used", "In the form"), tt("em_must", "Mandatory"), ""].map((h, i) => <th key={i} className={`${td} font-bold ${i === 0 || i > 2 ? "!text-center" : "!text-start"}`}>{h || <span className="sr-only">{tt("actions_col", "Actions")}</span>}</th>)}</tr></thead>
          {groups.map(([group, name]) => <tbody key={group}><tr><td colSpan={6} className={`${td} bg-indigo-50 text-[13px] font-bold text-indigo-950 dark:bg-indigo-950/40 dark:text-indigo-100`}>{name}</td></tr>
            {ENTRY_FIELDS[form].filter((f) => f.group === group && hit(tt(f.word, f.name))).map((f) => { const r = now.rules?.[f.key], off = Boolean(r?.off), label = tt(f.word, f.name); return <tr key={f.key} data-testid="em-row" className={off ? "text-slate-500" : ""}><td className={`${td} w-12 text-center`}>{++n}</td><td className={`${td} font-semibold ${off ? "line-through" : ""}`}>{label}</td><td className={td}>{types[f.type]}</td><td className={`${td} w-28 text-center`}>{check(`${label}: ${tt("em_used", "In the form")}`, !off, (v) => rule(f, { off: !v }), `em-use-${f.key}`)}</td><td className={`${td} w-28 text-center`}>{!off && check(`${label}: ${tt("em_must", "Mandatory")}`, r?.must ?? Boolean(f.must), (v) => rule(f, { must: v }), `em-must-${f.key}`)}</td><td className={`${td} w-24`} /></tr>; })}
            {own.filter((x) => x.group === group && hit(x.name)).map((x) => <tr key={x.key} data-testid="em-own" className="bg-emerald-50/50 dark:bg-emerald-950/20"><td className={`${td} w-12 text-center`}>{++n}</td><td className={`${td} font-semibold`}>{x.name}<span className="mt-0.5 block text-[11px] font-normal text-slate-600 dark:text-slate-400">{tt("em_own", "Added by you")}</span></td><td className={td}>{types[x.type]}</td><td className={`${td} text-center`}><CheckCircle2 className="mx-auto h-4 w-4 text-emerald-700" /></td><td className={`${td} text-center`}>{check(`${x.name}: ${tt("em_must", "Mandatory")}`, Boolean(x.must), (v) => put(form, { own: own.map((y) => (y.key === x.key ? { ...y, must: v } : y)) }), `em-must-${x.key}`)}</td>
              <td className={`${td} whitespace-nowrap text-center`}>{mayChange && <><button type="button" aria-label={`${tt("edit", "Edit")} ${x.name}`} onClick={() => setDraft({ ...x, must: Boolean(x.must) })} className="rounded p-1.5 text-blue-700 hover:bg-blue-50 dark:text-blue-300"><Pencil className="h-4 w-4" /></button><button type="button" aria-label={`${tt("remove", "Remove")} ${x.name}`} onClick={() => put(form, { own: own.filter((y) => y.key !== x.key) })} className="rounded p-1.5 text-rose-700 hover:bg-rose-50 dark:text-rose-300"><Trash2 className="h-4 w-4" /></button></>}</td></tr>)}</tbody>)}
        </table></div></DemoTablePanel>}
    </div>
  );
}
