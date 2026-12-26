"use client";

import type { ReactNode } from "react";
import { ArrowRight, Plane, Ship, Train, Truck } from "lucide-react";
import { containerOf, transportPlan, type Carrier, type TransportPart, type Way } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";

const ICON = { by_road: Truck, by_sea: Ship, by_air: Plane, by_rail: Train } as const;
export function partName(lang: string, p: TransportPart): string {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  if (p.role === "to_port") return tt("part_to_port", "Truck to port or airport");
  if (p.role === "from_port") return tt("part_from_port", "Truck to the last place");
  if (p.role === "between_ports") return tt("part_between", "Truck between two ports");
  return { by_road: tt("part_road", "By road"), by_sea: tt("part_sea", "By sea"), by_air: tt("part_air", "By air"), by_rail: tt("part_rail", "By train") }[p.way];
}
type Field = [keyof Carrier, string];
function waybillFields(lang: string, way: Way): Field[] {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  if (way === "by_sea") return [["containerNo", tt("container_no", "Container No.")], ["sealNo", tt("seal_no", "Seal No.")], ["blNo", tt("bl_no", "BL No.")], ["vessel", tt("vessel_name", "Vessel")]];
  if (way === "by_air") return [["waybillNo", tt("awb_no", "Air Waybill No.")], ["carriageNo", tt("flight_no", "Flight No.")]];
  return [["waybillNo", tt("rail_receipt_no", "Railway Receipt No.")], ["carriageNo", tt("wagon_no", "Wagon No.")]];
}

/** Step 3: every part of the way with its own truck, or its container, seal and BL. */
export function CustomerOrderTransportPlan({ lang, form, onChange, onChooseTruck, billChoice }: {
  lang: string; form: Record<string, any>;
  onChange: (key: string, patch: Partial<Carrier>) => void;
  onChooseTruck: (key: string, mode: "permanent" | "hired") => void;
  billChoice: (part: TransportPart) => ReactNode;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const parts = transportPlan(form);
  const box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
  const cap = "mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300";
  return (
    <ol className="m-0 list-none space-y-3 p-0" data-testid="transport-plan">
      {parts.map((p, i) => {
        const Icon = ICON[p.way], c = p.carrier, truck = p.way === "by_road", box2 = containerOf(form, p);
        return (
          <li key={p.key} data-testid={`part-${p.key}`} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-start gap-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-700 text-[11px] font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1 text-xs"><p className="m-0 flex items-center gap-1.5 text-[13px] font-bold text-slate-900 dark:text-white"><Icon className="h-4 w-4 text-blue-700 dark:text-blue-400" />{partName(lang, p)}</p><p className="m-0 mt-0.5 flex flex-wrap items-center gap-1 text-slate-600 dark:text-slate-300">{p.from || "—"}<ArrowRight className="h-3 w-3 rtl:rotate-180" />{p.to || "—"}</p></div>
            </div>
            {truck ? (
              <div className="grid grid-cols-1 items-end gap-2.5 sm:grid-cols-2">
                <label><span className={cap}>{tt("truck_from", "Truck")} *</span>
                  <select data-testid={`mode-${p.key}`} value={c.mode || ""} className={box} onChange={(e) => { const mode = e.target.value as Carrier["mode"]; onChange(p.key, { mode, truckId: "", truckNumber: "", driverName: "", driverMobile: "", company: "", vehicleType: "" }); if (mode === "permanent" || mode === "hired") onChooseTruck(p.key, mode); }}>
                    {!c.mode && <option value="">{tt("choose_truck_mode", "Choose...")}</option>}
                    <option value="permanent">{tt("permanent_truck_opt", "Permanent Truck (Fleet Master)")}</option>
                    <option value="hired">{tt("external_truck_opt", "Other / External Truck (Contractor)")}</option>
                    <option value="later">{tt("truck_later", "Add later")}</option>
                  </select></label>
                {(c.mode === "permanent" || c.mode === "hired") && <button type="button" onClick={() => onChooseTruck(p.key, c.mode as "permanent" | "hired")} className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold ${c.truckNumber ? "border border-slate-300 text-slate-900 dark:border-slate-700 dark:text-white" : "bg-blue-700 text-white hover:bg-blue-800"}`}><Truck className="h-3.5 w-3.5" />{c.truckNumber ? `${c.truckNumber}, ${tt("change", "Change")}` : tt("choose_truck", "Choose truck")}</button>}
                {box2 && <p className="m-0 text-xs text-slate-600 sm:col-span-2 dark:text-slate-300">{tt("carries", "Carries container")} <b className="text-slate-900 dark:text-white">{[box2.containerNo, box2.sealNo && `${tt("seal", "seal")} ${box2.sealNo}`, box2.blNo && `BL ${box2.blNo}`].filter(Boolean).join(", ")}</b></p>}
                {c.truckNumber && <div className="sm:col-span-2">{billChoice(p)}</div>}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {waybillFields(lang, p.way).map(([f, name]) => <label key={f}><span className={cap}>{name}</span><input data-testid={`${p.key}-${f}`} dir="ltr" value={String(c[f] ?? "")} onChange={(e) => onChange(p.key, { [f]: e.target.value })} className={box} /></label>)}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The same parts, read only, for the live report and the review step. */
export function TransportSummary({ lang, form }: { lang: string; form: Record<string, any> }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const facts = (rows: Array<[string, unknown]>) => rows.filter(([, v]) => v).map(([k, v]) => <span key={k} className="me-3 inline-block"><span className="text-slate-500 dark:text-slate-400">{k}: </span><b className="font-semibold">{String(v)}</b></span>);
  return (
    <ol data-testid="report-truck" className="m-0 list-none divide-y divide-slate-100 p-0 text-xs text-slate-900 dark:divide-slate-800 dark:text-white">
      {transportPlan(form).map((p, i) => {
        const Icon = ICON[p.way], c = p.carrier, sea = containerOf(form, p);
        const rows: Array<[string, unknown]> = p.way === "by_road"
          ? [[tt("driver_name", "Driver Name"), [c.driverName, c.driverMobile].filter(Boolean).join(", ")], [tt("transport_company", "Transport Company"), c.company], [tt("vehicle_type", "Vehicle Type"), c.vehicleType], ...(sea ? [[tt("container_no", "Container No."), sea.containerNo], [tt("seal_no", "Seal No."), sea.sealNo], [tt("bl_no", "BL No."), sea.blNo]] as Array<[string, unknown]> : [])]
          : waybillFields(lang, p.way).map(([f, name]) => [name, c[f]]);
        return (
          <li key={p.key} className="flex items-start gap-2.5 py-2 first:pt-0 last:pb-0">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
            <div className="min-w-0 flex-1">
              <p className="m-0 flex flex-wrap justify-between gap-x-3"><span><b>{i + 1}. {partName(lang, p)}</b> <span className="text-slate-500 dark:text-slate-400">{p.from || "—"} → {p.to || "—"}</span></span>{p.way === "by_road" && <b className={c.truckNumber ? "" : "text-amber-700 dark:text-amber-300"}>{c.truckNumber || (c.mode === "later" ? tt("assigned_later", "Will be added later") : tt("no_truck_chosen", "No truck yet"))}</b>}</p>
              <p className="m-0 mt-0.5 leading-relaxed">{facts(rows)}{p.way !== "by_road" && !rows.some(([, v]) => v) && <span className="text-amber-700 dark:text-amber-300">{p.way === "by_sea" ? tt("container_open", "Container, seal and BL not written yet") : tt("waybill_open", "Waybill not written yet")}</span>}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
