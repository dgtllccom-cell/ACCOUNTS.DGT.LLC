"use client";

/** The numbers of a customs entry: a name is chosen, its number and date are written, and + puts it on the list. */
import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { SearchSelect } from "@/components/ui/search-select";
import type { CustomsNumber, NumberName } from "@/lib/clearing/customs-numbers";
import { t } from "@/lib/i18n/ui";

export const NO_DRAFT: CustomsNumber = { key: "", name: "", no: "", date: "" };
const words = (lang: string) => (k: string, f: string) => t(lang as never, `com.${k}` as never, f);
const box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800", cap = "mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300";

export function CustomsNumbersEditor({ lang, names, numbers, draft, onDraft, onChange, onNewName }: {
  lang: string; names: NumberName[]; numbers: CustomsNumber[]; draft: CustomsNumber; onDraft: (d: CustomsNumber) => void; onChange: (l: CustomsNumber[]) => void; /** keeps a new name in the master form */ onNewName: (name: string) => Promise<NumberName>;
}) {
  const tt = words(lang), [at, setAt] = useState<number | null>(null), [error, setError] = useState(""), [fresh, setFresh] = useState<string | null>(null);
  const add = () => {
    if (!draft.name) return setError(tt("cn_pick_first", "First choose which number it is."));
    if (!draft.no.trim()) return setError(tt("cn_write_no", "Write the number."));
    if (numbers.some((x, i) => i !== at && x.name === draft.name && x.no.trim().toLowerCase() === draft.no.trim().toLowerCase())) return setError(tt("cn_twice", "This number is on the list already."));
    onChange(at === null ? [...numbers, { ...draft, no: draft.no.trim() }] : numbers.map((x, i) => (i === at ? { ...draft, no: draft.no.trim() } : x)));
    setAt(null); setError(""); onDraft(NO_DRAFT);
  };
  const make = async (text: string) => { const name = text.trim(); if (!name) return setError(tt("cn_write_name", "Write the new name first.")); try { const x = await onNewName(name); onDraft({ ...draft, key: x.key, name: x.name }); setError(""); setFresh(null); } catch (e: any) { setError(e?.message || tt("jr_not_saved", "This was not saved. Try again.")); } };
  const used = (x: NumberName) => numbers.some((y) => y.key === x.key);
  return (
    <div data-testid="customs-numbers" className="space-y-2.5">
      <div data-testid="cn-name"><SearchSelect label={tt("cn_which", "Which number")} value={draft.key} placeholder={tt("cn_pick", "Choose: GD, EGM, Barnama…")} createButtonPlacement="footer" createLabel={tt("cn_new", "+ New")} onCreateWithSearch={make} onCreateNew={() => { setFresh(""); setError(""); }}
        options={[...(draft.key && !names.some((x) => x.key === draft.key) ? [{ value: draft.key, label: draft.name }] : []), ...[...names].sort((a, b) => Number(used(a)) - Number(used(b))).map((x) => ({ value: x.key, label: `${used(x) ? "✓ " : ""}${x.name}` }))]}
        onValueChange={(key) => { const x = names.find((y) => y.key === key); onDraft({ ...draft, key, name: x?.name ?? "" }); setError(""); }} /></div>
      {fresh !== null && <div className="flex items-end gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/40" data-testid="cn-fresh">
        <label className="min-w-0 flex-1"><span className={cap}>{tt("cn_new_name", "Name of the number")}</span><input autoFocus data-testid="cn-fresh-name" maxLength={60} value={fresh} placeholder={tt("cn_example", "For example EGM No.")} onChange={(e) => setFresh(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void make(fresh); } }} className={box} /></label>
        <button type="button" data-testid="cn-fresh-save" onClick={() => void make(fresh)} className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800">{tt("save", "Save")}</button>
        <button type="button" aria-label={tt("cancel", "Cancel")} onClick={() => setFresh(null)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"><X className="h-4 w-4" /></button>
      </div>}
      <div className="grid grid-cols-[minmax(0,1fr)_140px_40px] items-end gap-2">
        <label className="min-w-0"><span className={cap}>{tt("cn_no", "Number")}</span><input data-testid="cn-no" dir="ltr" maxLength={80} value={draft.no} onChange={(e) => { onDraft({ ...draft, no: e.target.value }); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} className={box} /></label>
        <label className="min-w-0"><span className={cap}>{tt("date", "Date")}</span><input data-testid="cn-date" type="date" value={draft.date} onChange={(e) => onDraft({ ...draft, date: e.target.value })} className={box} /></label>
        <button type="button" data-testid="cn-add" aria-label={at === null ? tt("cn_add", "Add to the list") : tt("save", "Save")} title={at === null ? tt("cn_add", "Add to the list") : tt("save", "Save")} onClick={add} className="grid h-9 w-10 place-items-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="h-5 w-5" /></button>
      </div>
      {error && <p role="alert" className="m-0 text-xs font-bold text-rose-700 dark:text-rose-300">{error}</p>}
      {numbers.length > 0 && <ul className="m-0 list-none divide-y divide-slate-200 rounded-xl border border-slate-200 p-0 dark:divide-slate-800 dark:border-slate-800">
        {numbers.map((x, i) => <li key={i} data-testid="cn-line" className={`flex items-center gap-2 px-2.5 py-1.5 text-xs ${at === i ? "bg-amber-50 dark:bg-amber-950/40" : ""}`}>
          <span className="min-w-0 flex-1"><span className="block text-[11px] text-slate-600 dark:text-slate-400">{x.name}</span><bdi dir="ltr" className="block break-all font-mono font-bold">{x.no}</bdi></span>
          <bdi dir="ltr" className="shrink-0 font-mono text-[11px]">{x.date || "—"}</bdi>
          <button type="button" aria-label={`${tt("edit", "Edit")} ${x.name}`} onClick={() => { setAt(i); onDraft(x); setError(""); }} className="grid h-7 w-7 place-items-center rounded text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-slate-800"><Pencil className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label={`${tt("remove", "Remove")} ${x.name}`} onClick={() => { onChange(numbers.filter((_, n) => n !== i)); if (at !== null) { setAt(null); onDraft(NO_DRAFT); } }} className="grid h-7 w-7 place-items-center rounded text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-slate-800"><Trash2 className="h-3.5 w-3.5" /></button>
        </li>)}
      </ul>}
      {at !== null && <button type="button" onClick={() => { setAt(null); onDraft(NO_DRAFT); setError(""); }} className="flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:underline dark:text-slate-300"><X className="h-3 w-3" />{tt("cn_leave", "Leave it as it was")}</button>}
    </div>
  );
}

export function CustomsNumbersTable({ lang, numbers }: { lang: string; numbers: CustomsNumber[] }) {
  const tt = words(lang), td = "border border-slate-200 px-2.5 py-1.5 dark:border-slate-700";
  return <table data-no-cards data-testid="numbers-table" className="w-full border-collapse text-xs"><thead><tr className="bg-blue-50 text-indigo-950 dark:bg-slate-800 dark:text-slate-100"><th className={`${td} w-10 !text-center`}>#</th><th className={`${td} !text-start`}>{tt("name", "Name")}</th><th className={`${td} !text-start`}>{tt("cn_no", "Number")}</th><th className={`${td} !text-start`}>{tt("date", "Date")}</th></tr></thead>
    <tbody>{numbers.length ? numbers.map((x, i) => <tr key={i}><td className={`${td} text-center`}>{i + 1}</td><td className={td}>{x.name}</td><td className={`${td} font-mono font-bold`}><bdi dir="ltr">{x.no}</bdi></td><td className={`${td} font-mono`}><bdi dir="ltr">{x.date || "—"}</bdi></td></tr>)
      : <tr><td colSpan={4} className={`${td} py-4 text-center text-slate-600 dark:text-slate-400`}>{tt("cn_none", "No number added yet.")}</td></tr>}</tbody></table>;
}
