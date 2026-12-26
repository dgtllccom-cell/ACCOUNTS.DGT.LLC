"use client";

import React, { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { SHIP_ROUTES, routeOf, sameRoute, type ShipRoute } from "@/lib/purchases/booking-steps";
import { allShipTypes } from "@/lib/purchases/ship-type-library";
import { cn } from "@/lib/utils";
import { ShipTypeForm, TickRow } from "./ship-type-form";
import { useShipTypes } from "./use-ship-types";

/**
 * Ship Type of a purchase or sales booking: one drop-down with a tick on the chosen type and "New ship type" as its last row. A new type is
 * kept in Settings → Loading Types, so it is written once and offered everywhere.
 */
export function ShipTypeField({ form, saved = [], onPick, lang, className, id, testId, disabled, allow, labelOf }: {
  form: Record<string, unknown>; saved?: ShipRoute[]; onPick: (route: ShipRoute) => void; lang?: string | null; className: string; id?: string; testId?: string; disabled?: boolean;
  /** Offer only the types that fit the form. */
  allow?: (route: ShipRoute) => boolean;
  /** The form's own wording of a type. */
  labelOf?: (route: ShipRoute) => string;
}) {
  const s = useErpScreen("pbk", lang);
  const library = useShipTypes();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = routeOf(form);
  const options = allShipTypes(library.entries, saved, now.name ? [now] : []).filter((r) => !allow || allow(r) || sameRoute(r.name, now.name));
  const label = (r: ShipRoute) => { if (labelOf) return labelOf(r); const built = SHIP_ROUTES.find((x) => sameRoute(x.name, r.name)); return built?.key ? s.t(built.key, built.name) : r.name; };
  const show = (next: boolean) => { setOpen(next); setAdding(false); setError(""); };
  const save = async (type: ShipRoute) => {
    const known = options.find((r) => sameRoute(r.name, type.name));
    if (known) { onPick(known); show(false); return; }
    setBusy(true); setError("");
    try {
      await library.add(type);
      onPick({ name: type.name, modes: type.modes, transit: type.transit });
      show(false);
    } catch (problem) {
      setError((problem instanceof Error && problem.message) || s.t("ship_not_saved", "The type was not saved. Try again."));
    } finally { setBusy(false); }
  };
  return (
    <Popover open={open && !disabled} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button id={id} type="button" data-testid={testId} data-value={now.name} disabled={disabled} aria-haspopup="listbox" className={cn(className, "flex items-center justify-between gap-2 text-start")}>
          <span className="min-w-0 flex-1 truncate">{now.name ? label(now) : s.t("ship_select", "Select")}</span><ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" dir={s.dir} className="w-[var(--radix-popover-trigger-width)] min-w-64 p-1.5">
        {adding ? <ShipTypeForm lang={lang} busy={busy} error={error} onCancel={() => { setAdding(false); setError(""); }} onSave={(type) => void save(type)} /> : (
          <>
            <div role="listbox" aria-label={s.t("ship_type", "Ship Type")} className="max-h-72 overflow-y-auto">
              {options.map((r) => <TickRow key={r.name} on={sameRoute(r.name, now.name)} onClick={() => { onPick(r); show(false); }}>{label(r)}</TickRow>)}
            </div>
            <button type="button" data-testid="ship-type-new" onClick={() => setAdding(true)} className="mt-1 flex min-h-10 w-full items-center gap-2 border-t border-slate-200 px-2.5 pt-1 text-[13px] font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800">
              <Plus className="h-4 w-4" aria-hidden="true" />{s.t("ship_new", "New ship type")}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
