"use client";

import { useCallback, useEffect, useState } from "react";
import { SearchSelect } from "@/components/ui/search-select";
import { apiGet, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";

export type TruckType = { code: string; name_en: string } & Record<string, unknown>;
let loaded: Promise<TruckType[]> | null = null;
const read = () => (loaded ??= apiGet<{ options: Array<TruckType & { category: string }> }>("/api/erp/master-data/truck-options").then((d) => (d.options ?? []).filter((o) => o.category === "truck_type")).catch(() => { loaded = null; return []; }));

/** The truck types of Truck Registration's own master. An order keeps the type's English name, Truck Master its code. */
export function useTruckTypes() {
  const [types, setTypes] = useState<TruckType[]>([]);
  useEffect(() => { let live = true; void read().then((l) => { if (live) setTypes(l); }); return () => { live = false; }; }, []);
  const find = (v: string) => types.find((x) => x.code.toLowerCase() === v.trim().toLowerCase() || x.name_en.toLowerCase() === v.trim().toLowerCase());
  const add = useCallback(async (name: string) => {
    const { option } = await apiPost<{ option: TruckType }>("/api/erp/master-data/truck-options", { category: "truck_type", name });
    loaded = null; setTypes(await read());
    return option;
  }, []);
  return { types, add, nameOf: (v: string) => find(v)?.name_en ?? v, codeOf: (v: string) => find(v)?.code ?? v };
}

export function TruckTypeSelect({ lang, label, value, onChange, extra = [], testId }: { lang: string; label: string; value: string; onChange: (value: string) => void; /** fixed choices of the form shown before the master's */ extra?: Array<{ value: string; label: string }>; testId?: string }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const { types, add, nameOf } = useTruckTypes();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = extra.some((e) => e.value === value) ? value : nameOf(value);
  const options = [...extra, ...types.map((x) => ({ value: x.name_en, label: String(x[`name_${lang}`] || x.name_en) }))];
  if (shown && !options.some((o) => o.value === shown)) options.push({ value: shown, label: shown });
  const save = async () => {
    if (!name?.trim()) return;
    setBusy(true); setError("");
    try { onChange((await add(name.trim())).name_en); setName(null); } catch (e: any) { setError(e?.message || tt("scenario_not_saved", "The name was not saved. Try again.")); } finally { setBusy(false); }
  };
  return (
    <div data-testid={testId} className="min-w-0">
      <SearchSelect label={label} value={shown} placeholder={tt("pick_from_master", "Select from the master...")} options={options} createButtonPlacement="inside" createLabel={tt("new_plain", "+ New")} onCreateNew={() => setName("")} onCreateWithSearch={async (q: string) => setName(q)} onValueChange={onChange} />
      {name !== null && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <input autoFocus aria-label={tt("truck_type_new", "New truck type")} placeholder={tt("truck_type_new", "New truck type")} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} className="h-9 min-w-0 flex-1 rounded-lg border border-blue-300 bg-white px-2.5 text-xs text-slate-900 dark:border-blue-800 dark:bg-slate-950 dark:text-white" />
          <button type="button" disabled={busy || !name.trim()} onClick={() => void save()} className="h-9 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">{tt("save", "Save")}</button>
          <button type="button" onClick={() => setName(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200">{tt("cancel", "Cancel")}</button>
          {error && <p role="alert" className="m-0 w-full text-xs font-bold text-rose-700 dark:text-rose-300">{error}</p>}
        </div>
      )}
    </div>
  );
}
