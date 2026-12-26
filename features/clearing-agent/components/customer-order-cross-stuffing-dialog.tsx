"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { stuffingMissing, type CrossStuffing, type StuffingField, type StuffingVehicle } from "@/lib/clearing/cross-stuffing";
import type { KnownTruck } from "@/features/clearing-agent/components/customer-order-external-truck-dialog";
import { t } from "@/lib/i18n/ui";

/** Goods move from one container or truck into another: both vehicles are written, side by side. */
export function CustomerOrderCrossStuffingDialog({ lang, initial, trucks, onClose, onApply }: { lang: string; initial: CrossStuffing; trucks: KnownTruck[]; onClose: () => void; onApply: (c: CrossStuffing) => void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const missing = tried ? stuffingMissing(form) : [];
  const box = (f: StuffingField) => `w-full rounded-xl border bg-white px-3 py-2 text-xs text-slate-900 dark:bg-slate-800 dark:text-white ${missing.includes(f) ? "border-rose-500" : "border-slate-200 dark:border-slate-700"}`;
  const caption = "mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300";
  const set = (side: "from" | "to", patch: Partial<StuffingVehicle>) => setForm((c) => ({ ...c, [side]: { ...c[side], ...patch } }));

  const vehicle = (side: "from" | "to", title: string) => {
    const v = form[side];
    const container = v.kind === "container";
    const input = (f: keyof StuffingVehicle, label: string, must: boolean) => (
      <label className="block"><span className={caption}>{label}{must ? " *" : ""}</span>
        <input dir={f === "truckName" || f === "driverName" ? "auto" : "ltr"} data-testid={`stuff-${side}-${f}`} aria-invalid={missing.includes(`${side}.${f}`)} value={v[f]} onChange={(e) => set(side, { [f]: e.target.value })} className={box(`${side}.${f}`)} /></label>
    );
    return (
      <fieldset className="m-0 min-w-0 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <legend className="px-1 text-xs font-bold text-slate-900 dark:text-white">{title}</legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block"><span className={caption}>{tt("vehicle_kind", "Vehicle")} *</span>
            <select data-testid={`stuff-${side}-kind`} value={v.kind} onChange={(e) => set(side, { kind: e.target.value as StuffingVehicle["kind"], ...(e.target.value === "container" ? {} : { containerNumber: "", blNumber: "" }) })} className={box(`${side}.kind`)}>
              <option value="">{tt("select_vehicle_kind", "Select...")}</option>
              <option value="container">{tt("kind_container", "Container")}</option>
              <option value="open_truck">{tt("kind_open_truck", "Open truck")}</option>
              <option value="covered_truck">{tt("kind_covered_truck", "Covered truck")}</option>
            </select></label>
          <label className="block"><span className={caption}>{tt("from_truck_master", "From Truck Master")}</span>
            <select value="" onChange={(e) => { const k = trucks.find((x) => x.id === e.target.value) as (KnownTruck & Record<string, any>) | undefined; if (k) set(side, { truckNumber: k.truck_number, driverName: k.driver_name || v.driverName, driverMobile: k.driver_mobile || v.driverMobile, truckName: k.truck_type || v.truckName }); }} className={box("place").replace("border-rose-500", "border-slate-200")}>
              <option value="">{tt("fill_from_truck", "Fill from a saved truck")}</option>
              {trucks.map((k) => <option key={k.id} value={k.id}>{k.truck_number}</option>)}
            </select></label>
          {container && input("containerNumber", tt("container_no", "Container No."), true)}
          {container && input("blNumber", tt("bl_no", "BL No."), true)}
          {v.kind && !container && input("truckName", tt("truck_name", "Truck Name"), true)}
          {input("truckNumber", tt("truck_no", "Truck No."), true)}
          {input("driverName", tt("driver_name", "Driver Name"), true)}
          {input("driverMobile", tt("driver_mobile", "Driver Mobile"), false)}
        </div>
      </fieldset>
    );
  };

  return (
    <SimpleModal title={tt("cross_stuffing", "Cross-Stuffing")} onClose={onClose} className="w-[95vw] max-w-4xl rounded-2xl">
      <div className="space-y-3 p-4" data-testid="cross-stuffing">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block"><span className={caption}>{tt("stuffing_place", "Place")} *</span><input data-testid="stuff-place" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} className={box("place")} /></label>
          <label className="block"><span className={caption}>{tt("date", "Date")}</span><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={box("place").replace("border-rose-500", "border-slate-200")} /></label>
        </div>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[1fr_auto_1fr]">
          {vehicle("from", tt("unload_from", "Unload from"))}
          <ArrowRight aria-hidden className="mx-auto h-5 w-5 rotate-90 self-center text-slate-400 lg:rotate-0" />
          {vehicle("to", tt("load_into", "Load into"))}
        </div>
        {missing.length > 0 && <p role="alert" className="m-0 text-xs font-bold text-rose-700 dark:text-rose-300">{tt("fill_marked", "Fill the fields marked in red.")}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200">{tt("cancel", "Cancel")}</button>
          <button type="button" onClick={() => { if (stuffingMissing(form).length) setTried(true); else onApply(form); }} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700">{tt("save_cross_stuffing", "Save cross-stuffing")}</button>
        </div>
      </div>
    </SimpleModal>
  );
}
