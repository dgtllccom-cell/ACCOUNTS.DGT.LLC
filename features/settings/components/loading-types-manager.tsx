"use client";

/** Settings → Loading Types: the ship types offered in Purchase Booking, Sales Booking and Loading. */

import React, { useState } from "react";
import { Loader2, Ship, Trash2 } from "lucide-react";
import { MODE_WORD, ShipTypeForm } from "@/components/forms/ship-type-form";
import { useShipTypes } from "@/components/forms/use-ship-types";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ListBar } from "@/components/ui/list-bar";
import { SHIP_ROUTES, sameRoute, type ShipRoute } from "@/lib/purchases/booking-steps";

export function LoadingTypesManager() {
  const s = useErpScreen("pbk");
  const { entries, loading, add, remove } = useShipTypes();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formKey, setFormKey] = useState(0);
  const run = async (work: () => Promise<unknown>, done?: () => void) => {
    setBusy(true); setError("");
    try { await work(); done?.(); } catch (problem) { setError((problem instanceof Error && problem.message) || s.t("ship_not_saved", "The type was not saved. Try again.")); } finally { setBusy(false); }
  };
  const save = (type: ShipRoute) => {
    if ([...SHIP_ROUTES, ...entries].some((r) => sameRoute(r.name, type.name))) { setError(s.t("ship_exists", "This name is already in the list.")); return; }
    void run(() => add(type), () => setFormKey((n) => n + 1));
  };
  const ways = (r: ShipRoute) => [...r.modes.map((m) => s.t(...MODE_WORD[m])), ...(r.transit ? [s.t("ship_new_transit", "With transit in between")] : [])].join(" + ");
  const cell = "px-3 py-2.5 text-start text-[13px]";
  return (
    <section dir={s.dir} className="mx-auto w-full max-w-5xl space-y-4 p-2 sm:p-4">
      <header className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Ship className="h-5 w-5" /></span>
        <div><h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">{s.t("ltypes_title", "Loading Types")}</h1>
          <p className="text-[13px] text-slate-600 dark:text-slate-300">{s.t("ltypes_sub", "Write a type once: it is offered in Purchase Booking, Sales Booking and Loading.")}</p></div>
      </header>
      <div className="grid items-start gap-4 md:grid-cols-[320px_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="px-2 pt-2 text-sm font-bold text-slate-900 dark:text-slate-100">{s.t("ship_new", "New ship type")}</h2>
          <ShipTypeForm key={formKey} busy={busy} error={error} onSave={save} />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <ListBar title={s.t("ltypes_title", "Loading Types")} count={SHIP_ROUTES.length + entries.length} />
          <div className="overflow-x-auto">
          <table className="w-full"><thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800"><tr>
            <th className={cell}>{s.t("ship_type", "Ship Type")}<span className="block text-[10px] font-medium normal-case">{s.t("ship_new_modes", "How the goods travel")}</span></th><th className={cell}>{s.t("ltypes_by", "Added by")}</th><th className="w-14" />
          </tr></thead><tbody>
            {SHIP_ROUTES.map((r) => <tr key={r.name} className="border-t border-slate-200 dark:border-slate-700"><td className={cell}><b>{s.t(r.key!, r.name)}</b><span className="block text-[11.5px] text-slate-500">{ways(r)}</span></td><td className={cell}>{s.t("ltypes_builtin", "Built in")}</td><td /></tr>)}
            {entries.map((r) => <tr key={r.id} data-testid="loading-type-row" className="border-t border-slate-200 dark:border-slate-700"><td className={cell}><b><bdi>{r.name}</bdi></b><span className="block text-[11.5px] text-slate-500">{ways(r)}</span></td><td className={cell}><bdi>{r.createdByName || "—"}</bdi></td>
              <td><button type="button" disabled={busy} aria-label={`${s.t("ltypes_remove", "Remove")} ${r.name}`} onClick={() => { if (window.confirm(s.t("ltypes_confirm", "Remove this type from the list? Saved bills keep it."))) void run(() => remove(r.id)); }}
                className="grid h-10 w-10 place-items-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300"><Trash2 className="h-4 w-4" /></button></td></tr>)}
          </tbody></table>
          </div>
          {loading && <p className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin text-slate-500" /></p>}
        </div>
      </div>
    </section>
  );
}
