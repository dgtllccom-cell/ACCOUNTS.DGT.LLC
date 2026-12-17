"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { SHIP_TYPES, SHIP_ROUTES, routeOf, sameRoute, type ShipRoute, type ShipType } from "@/lib/purchases/booking-steps";

const MODE_WORD: Record<ShipType, [string, string]> = { "By Sea": ["ship_sea", "By Sea"], "By Road": ["ship_road", "By Road"], "By Train": ["ship_train", "By Train"], "By Air": ["ship_air", "By Air"] };

/** Ship Type of a purchase or sales booking: direct, with transit, road and sea together, or a way of the user's own. */
export function ShipTypeField({ form, saved = [], onPick, lang, className, id, testId, disabled }: {
  form: Record<string, unknown>; saved?: ShipRoute[]; onPick: (route: ShipRoute) => void; lang?: string | null; className: string; id?: string; testId?: string; disabled?: boolean;
}) {
  const s = useErpScreen("pbk", lang);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [modes, setModes] = useState<ShipType[]>(["By Sea"]);
  const [transit, setTransit] = useState(false);
  const now = routeOf(form);
  const own = [...saved, now].filter((r, i, all) => r.name && !SHIP_ROUTES.some((x) => sameRoute(x.name, r.name)) && all.findIndex((x) => sameRoute(x.name, r.name)) === i);
  const label = (r: ShipRoute) => { const built = SHIP_ROUTES.find((x) => sameRoute(x.name, r.name)); return built?.key ? s.t(built.key, built.name) : r.name; };
  const options = [...SHIP_ROUTES, ...own];
  const save = () => {
    const clean = name.trim().slice(0, 60);
    if (!clean || !modes.length) return;
    onPick(options.find((r) => sameRoute(r.name, clean)) ?? { name: clean, modes: SHIP_TYPES.filter((m) => modes.includes(m)), transit });
    setAdding(false); setName(""); setModes(["By Sea"]); setTransit(false);
  };
  return (
    <div className="space-y-1.5">
      <select id={id} data-testid={testId} disabled={disabled} value={now.name} onChange={(e) => { const r = options.find((x) => x.name === e.target.value); if (r) onPick(r); }} className={className}>
        {!now.name && <option value="">{s.t("ship_select", "Select")}</option>}
        {options.map((r) => <option key={r.name} value={r.name}>{label(r)}</option>)}
      </select>
      {!adding ? (
        <button type="button" data-testid="ship-type-new" disabled={disabled} onClick={() => setAdding(true)} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-blue-400 bg-blue-50 text-xs font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-50 dark:bg-blue-950/40 dark:text-blue-200">
          <Plus className="h-4 w-4" aria-hidden="true" />{s.t("ship_new", "New ship type")}
        </button>
      ) : (
        <div data-testid="ship-type-form" className="space-y-2.5 rounded-lg border border-blue-300 bg-blue-50/60 p-2.5 dark:border-blue-800 dark:bg-blue-950/30">
          <input autoFocus maxLength={60} data-testid="ship-type-name" aria-label={s.t("ship_new_name", "Name of the ship type")} placeholder={s.t("ship_new_name", "Name of the ship type")} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} className={className} />
          <div role="group" aria-label={s.t("ship_new_modes", "How the goods travel")} className="grid grid-cols-2 gap-1.5">
            {SHIP_TYPES.map((m) => (
              <button key={m} type="button" aria-pressed={modes.includes(m)} onClick={() => setModes((l) => (l.includes(m) ? l.filter((x) => x !== m) : [...l, m]))} className="h-8 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{s.t(...MODE_WORD[m])}</button>
            ))}
            <button type="button" aria-pressed={transit} onClick={() => setTransit((v) => !v)} className="col-span-2 h-8 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 aria-pressed:border-violet-600 aria-pressed:bg-violet-600 aria-pressed:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{s.t("ship_new_transit", "With transit in between")}</button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setAdding(false)} className="h-9 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{s.t("ship_new_cancel", "Cancel")}</button>
            <button type="button" data-testid="ship-type-save" disabled={!name.trim() || !modes.length} onClick={save} className="h-9 rounded-lg bg-blue-700 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">{s.t("save", "Save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
