"use client";

import React, { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { SHIP_TYPES, type ShipRoute, type ShipType } from "@/lib/purchases/booking-steps";
import { cn } from "@/lib/utils";

export const MODE_WORD: Record<ShipType, [string, string]> = { "By Sea": ["ship_sea", "By Sea"], "By Road": ["ship_road", "By Road"], "By Train": ["ship_train", "By Train"], "By Air": ["ship_air", "By Air"] };

/** A row with a tick box, as in a drop-down list. */
export function TickRow({ on, children, onClick, role = "option", testId }: { on: boolean; children: React.ReactNode; onClick: () => void; role?: "option" | "checkbox"; testId?: string }) {
  return (
    <button type="button" role={role} data-testid={testId} {...(role === "option" ? { "aria-selected": on } : { "aria-checked": on })} onClick={onClick}
      className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-start text-[13px] font-semibold text-slate-800 hover:bg-blue-50 dark:text-slate-100 dark:hover:bg-slate-800">
      <span className={cn("grid h-[18px] w-[18px] shrink-0 place-items-center rounded border p-0.5", on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-400 bg-white text-transparent dark:border-slate-500 dark:bg-slate-900")}><Check className="h-3 w-3" strokeWidth={3.5} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}

/** Name + ticked ways of travel of a new loading type: used in the drop-down of the bookings and in Settings. */
export function ShipTypeForm({ lang, busy, error, onCancel, onSave }: { lang?: string | null; busy?: boolean; error?: string; onCancel?: () => void; onSave: (type: ShipRoute) => void }) {
  const s = useErpScreen("pbk", lang);
  const [name, setName] = useState("");
  const [modes, setModes] = useState<ShipType[]>(["By Sea"]);
  const [transit, setTransit] = useState(false);
  const ready = Boolean(name.trim()) && modes.length > 0 && !busy;
  const save = () => { if (ready) onSave({ name: name.trim().slice(0, 60), modes: SHIP_TYPES.filter((m) => modes.includes(m)), transit }); };
  const label = s.t("ship_new_name", "Name of the ship type");
  return (
    <div dir={s.dir} data-testid="ship-type-form" className="space-y-2 p-2">
      <input autoFocus maxLength={60} data-testid="ship-type-name" aria-label={label} placeholder={label} value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
      <div role="group" aria-label={s.t("ship_new_modes", "How the goods travel")}>
        {SHIP_TYPES.map((m) => <TickRow key={m} role="checkbox" on={modes.includes(m)} onClick={() => setModes((l) => (l.includes(m) ? l.filter((x) => x !== m) : [...l, m]))}>{s.t(...MODE_WORD[m])}</TickRow>)}
        <TickRow role="checkbox" on={transit} onClick={() => setTransit((v) => !v)}>{s.t("ship_new_transit", "With transit in between")}</TickRow>
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="h-10 flex-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{s.t("ship_new_cancel", "Cancel")}</button>}
        <button type="button" data-testid="ship-type-save" disabled={!ready} onClick={save} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{s.t("save", "Save")}</button>
      </div>
    </div>
  );
}
