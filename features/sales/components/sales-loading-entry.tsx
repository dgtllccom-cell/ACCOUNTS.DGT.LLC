"use client";

import React, { useMemo, useState, type FormEvent } from "react";
import { Anchor, FileText, Globe2, Package, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Th } from "@/components/ui/translated-th";
import { LoadingWorkflow, LoadingWorkflowReport, type LoadingWorkflowStep } from "@/components/ui/loading-workflow";
import { LoadingEntryPanel } from "@/components/erp/loading-entry-panel";
import { VoiceFormFill } from "@/components/voice-form-fill";
import { LoadingReceivingCell } from "@/features/journal/components/loading-receiving-cell";
import { TruckEntryPicker, type TruckEntryValue } from "@/features/clearing-agent/components/truck-entry-picker";
import { BookingRouteFields } from "@/features/location-master/components/booking-route-fields";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { remainingOf, type LoadingEntryValues } from "@/lib/loading/entry-model";
import { CONTAINER_TYPES, loadingProgress, localLoadingContainer, localLoadingPanelEntries, type LoadingOrder, type LoadingRecord, type LoadingParties, type SalesLoadingSource } from "@/lib/sales/loading-workflow";

import { LoadingPartiesFields } from "@/components/erp/loading-parties";

export type LoadingText = (key: string, fallback: string) => string;
const input = "w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
/** Local Sales and by-road bookings load trucks: the truck comes from the central Truck Registration (or is entered as temporary). */
export const usesTruckLoading = (source: SalesLoadingSource, shippingMode: string) => source === "local" || /road|truck/i.test(shippingMode || "");
const blank = (order: LoadingOrder, truck = false) => ({
  containerNumber: "", containerType: (truck ? "Truck" : "40 FT") as (typeof CONTAINER_TYPES)[number], loadingDate: "", receivedDate: "",
  loadingCountry: order.loadingCountry, loadingPort: order.loadingPort, receivedCountry: order.receivedCountry,
  receivedPort: order.receivedPort, loadingCountryId: order.loadingCountryId, loadingLocationId: order.loadingLocationId,
  receivedCountryId: order.receivedCountryId, receivedLocationId: order.receivedLocationId, loadingMode: order.loadingMode, receivingMode: order.receivingMode, vessel: order.vessel, bl: order.bl, shippingLine: order.shippingLine,
  voyage: order.voyage, seal: "", vehicle: "", driver: "", driverMobile: "", flight: "", awb: "", rail: "", remarks: "",
  truckRegistrationType: (truck ? "registered" : "") as "registered" | "temporary" | "", truckId: "", truckOwner: "", transportCompany: "",
  parties: undefined as LoadingParties | undefined,
  items: [] as { line: number; quantity: string; gross: string; net: string }[],
});
type Draft = ReturnType<typeof blank>;
const truckValue = (c: Draft): TruckEntryValue => ({
  truck_registration_type: c.truckRegistrationType === "temporary" ? "temporary" : "registered", truck_id: c.truckId, truck_number: c.vehicle,
  truck_driver_name: c.driver, truck_driver_mobile: c.driverMobile, truck_owner_name: c.truckOwner, truck_transport_company: c.transportCompany,
});
function label(key: string, name: string): [string, string] { return [key, name]; }
const operationalFields = {
  loadingDate: label("sales_loading.loading_date", "Loading Date"), receivedDate: label("sales_loading.received_date", "Actual Received Date"),
  // plain route text fields: Local Sales keeps its existing simple form (no Route & Location Master picker)
  loadingCountry: label("sales_loading.loading_country", "Loading Country"), loadingPort: label("sales_loading.loading_port", "Loading Port"),
  receivedCountry: label("sales_loading.received_country", "Receiving Country"), receivedPort: label("sales_loading.received_port", "Receiving Port"),
  vessel: label("sales_loading.vessel", "Vessel Name"), bl: label("sales_loading.bl", "B/L Number"),
  shippingLine: label("sales_loading.shipping_line", "Shipping Line"), voyage: label("sales_loading.voyage", "Voyage No."), seal: label("sales_loading.seal", "Seal Number"),
  vehicle: label("sales_loading.vehicle", "Vehicle No."), driver: label("sales_loading.driver", "Driver Name"), driverMobile: label("sales_loading.driver_mobile", "Driver Mobile"),
  flight: label("sales_loading.flight", "Flight Details"), awb: label("sales_loading.awb", "Air Waybill"), rail: label("sales_loading.rail", "Rail Reference"),
} as const;

type EntryProps = { source?: SalesLoadingSource; order: LoadingOrder; records: LoadingRecord[]; tt: LoadingText; onBack: () => void; onSaved: () => void };

/** Local Sales loads trucks through the shared "New Loading Entry" side panel; a Sales Booking keeps its container workflow below. */
export function SalesLoadingEntry(props: EntryProps) {
  return props.source === "local" ? <LocalLoadingPanel {...props}/> : <BookingLoadingEntry {...props}/>;
}

function LocalLoadingPanel({ order, records, tt, onBack, onSaved }: EntryProps) {
  const lang = useActiveLanguage();
  const { loadedByLine } = loadingProgress(order.goods, records);
  const units = [...new Set(order.goods.map(g => g.unit).filter(Boolean))];
  const unit = units.length === 1 ? units[0] : "";
  const entries = useMemo(() => localLoadingPanelEntries(records, unit), [records, unit]);
  const only = order.goods.length === 1 ? order.goods[0] : null;
  // Several goods lines: the panel's quantity cap follows the selected line. One line: its weights pre-fill proportionally.
  const goodsOptions = order.goods.length > 1 ? order.goods.map(g => ({ key: String(g.line), label: [g.goods, g.lot].filter(Boolean).join(" / "), remaining: remainingOf(g.quantity, loadedByLine.get(g.line) ?? 0) })) : undefined;
  const saveError = tt("sales_loading.save_error", "Could not save loading. Check the fields and try again.");
  async function save(values: LoadingEntryValues): Promise<{ ok: true } | { ok: false; error: string }> {
    const container = localLoadingContainer(order, loadedByLine, values);
    if (!container) return { ok: false, error: tt("sales_loading.choose_line", "Select at least one goods line in every container.") };
    try {
      const res = await fetch("/api/erp/sales/loading", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "local", orderId: order.id, containers: [container] }) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        // The refusal stays visible in the panel: the known codes are translated, anything else shows the server's own message.
        const code = data?.error?.code;
        return { ok: false, error: code === "OVERLOAD" ? tt("sales_loading.overload", "The quantity exceeds the remaining balance of a goods line.")
          : code === "DUPLICATE_CONTAINER" ? tt("sales_loading.duplicate_container", "This container is already on this booking.")
          : code === "TRUCK_NOT_REGISTERED" ? tt("sales_loading.truck_not_registered", "The selected truck is not an active registered truck.")
          : data?.error?.message || saveError };
      }
      onSaved();
      return { ok: true };
    } catch { return { ok: false, error: saveError }; }
  }
  return <div data-testid="sales-loading-entry"><LoadingEntryPanel open stepped exportDetailsOptional lang={lang} onClose={onBack} onSubmit={save}
    header={{ billNo: order.bookingNo, goodsName: order.goods.map(g => g.goods).filter(Boolean).join(", "), unit }}
    booked={order.goods.reduce((total, g) => total + g.quantity, 0)} loaded={order.goods.reduce((total, g) => total + (loadedByLine.get(g.line) ?? 0), 0)}
    entries={entries} goodsOptions={goodsOptions} billWeights={only && (only.gross > 0 || only.net > 0) ? { gross: only.gross, net: only.net } : undefined}/></div>;
}

function BookingLoadingEntry({ source = "booking", order, records, tt, onBack, onSaved }: EntryProps) {
  const lang = useActiveLanguage();
  const direction = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";
  const truckLoading = usesTruckLoading(source, order.shippingMode);
  const [containers, setContainers] = useState<Draft[]>([blank(order, truckLoading)]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const progress = loadingProgress(order.goods, records);
  const patch = (index: number, newValues: Partial<Draft>) => setContainers(c => c.map((row, i) => i === index ? { ...row, ...newValues } : row));
  const toggleLine = (index: number, line: number) => {
    const fields = containers[index].items;
    patch(index, { items: fields.some(it => it.line === line) ? fields.filter(it => it.line !== line) : [...fields, { line, quantity: "", gross: "", net: "" }] });
  };
  const patchItem = (index: number, line: number, key: "quantity" | "gross" | "net", value: string) => patch(index, { items: containers[index].items.map(it => it.line === line ? { ...it, [key]: value } : it) });
  async function save(ev: FormEvent) {
    ev.preventDefault();
    setError("");
    if (saving) return;
    if (containers.some(c => c.items.length < 1)) { setError(tt("sales_loading.choose_line", "Select at least one goods line in every container.")); return; }
    if (truckLoading && containers.some(c => c.truckRegistrationType === "registered" ? !c.truckId : !c.vehicle.trim())) {
      setError(tt("sales_loading.truck_required", "Select a registered truck, or enter the temporary truck number, for every loading.")); return;
    }
    setSaving(true);
    try {
      const payload = containers.map(c => ({ ...c, receivedDate: c.receivedDate || null, items: c.items.map(it => ({ ...it, quantity: +it.quantity, gross: +it.gross, net: +it.net })) }));
      const res = await fetch("/api/erp/sales/loading", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, orderId: order.id, containers: payload }) });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const msg = data.error?.code === "OVERLOAD" ? tt("sales_loading.overload", "The quantity exceeds the remaining balance of a goods line.")
          : data.error?.code === "DUPLICATE_CONTAINER" ? tt("sales_loading.duplicate_container", "This container is already on this booking.")
          : data.error?.code === "TRUCK_NOT_REGISTERED" ? tt("sales_loading.truck_not_registered", "The selected truck is not an active registered truck.")
          : tt("sales_loading.save_error", "Could not save loading. Check the fields and try again.");
        throw new Error(msg);
      }
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : tt("sales_loading.save_error", "Could not save loading. Check the fields and try again.")); }
    finally { setSaving(false); }
  }
  const field = (caption: string, value: string) => <div key={caption} className="rounded-md bg-slate-50 p-3 dark:bg-slate-800"><dt className="text-xs text-slate-500">{caption}</dt><dd className="font-semibold">{value || "–"}</dd></div>;
  const bill = <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">{[field(tt("plrf.bill_ref_no", "Bill / Ref No"), order.bookingNo), field(tt("plrf.issue_date", "Issue Date"), order.orderDate), field(tt("plrf.shipping_mode", "Shipping Mode"), order.shippingMode), field(tt("sales_loading.branch", "Branch Name"), [order.mainBranch, order.cityBranch].filter(Boolean).join(" / "))]}</dl>;
  const parties = <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">{[field(tt("plrf.notify_party", "Notify Party"), order.notify), field(tt("plrf.importer", "Importer / Consignee"), order.customer), field(tt("plrf.exporter", "Exporter / Shipper"), order.shipper || order.supplier), field(tt("sales_loading.purchase_dr", "Purchase DR"), order.purchaseDR.join(" / ")), field(tt("sales_loading.sales_cr", "Sales CR"), order.salesCR.join(" / "))]}</dl>;
  const goods = <div className="overflow-auto"><table className="w-full min-w-[360px] text-sm"><thead className="bg-slate-100 dark:bg-slate-800"><tr>{[["sales_loading.goods", "Goods Name"], ["sales_loading.lot", "Lot Name"], ["plrf.total_qty", "Total Qty"], ["plrf.loaded", "Loaded"], ["plrf.balance", "Balance"]].map(([key, name]) => <Th scope="col" key={key} className="p-2 text-start">{tt(key, name)}</Th>)}</tr></thead><tbody>{order.goods.map(g => <tr key={g.line} className="border-b border-slate-100 dark:border-slate-800"><td className="p-2">{g.goods}</td><td>{g.lot || "–"}</td><td>{g.quantity} {g.unit}</td><td>{progress.loadedByLine.get(g.line) ?? 0}</td><td>{Math.max(0, g.quantity - (progress.loadedByLine.get(g.line) ?? 0))}</td></tr>)}</tbody></table></div>;
  const loading = <form onSubmit={save} className="space-y-4">
          {containers.map((c, index) => <fieldset key={index} disabled={saving} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <legend className="px-1 font-bold text-blue-800 dark:text-blue-300">{tt("plrf.col_container", "Container")} {index + 1}</legend>
            <VoiceFormFill context="loading" lang={lang} compact onApply={values => {
              const pick = (key: string) => String(values[key] ?? "").trim();
              const quantity = Number(values.quantity);
              // Voice fills the selected Sales draft only; the operator still reviews and submits it.
              patch(index, {
                containerNumber: pick("containerNumbers").toUpperCase() || c.containerNumber,
                bl: pick("blNumber") || c.bl,
                vessel: pick("vesselName") || c.vessel,
                items: c.items.length === 1 && Number.isFinite(quantity) && quantity > 0 ? [{ ...c.items[0], quantity: String(quantity) }] : c.items,
              });
            }}/>
            {truckLoading && <TruckEntryPicker langProp={lang} disabled={saving} value={truckValue(c)} onChange={next => patch(index, {
              truckRegistrationType: next.truck_registration_type, truckId: next.truck_id, vehicle: next.truck_number.toUpperCase(),
              driver: next.truck_driver_name, driverMobile: next.truck_driver_mobile, truckOwner: next.truck_owner_name, transportCompany: next.truck_transport_company,
              // the truck number is the loading's reference unless a container number was typed separately
              containerNumber: !c.containerNumber || c.containerNumber === c.vehicle.replace(/\s+/g, "") ? next.truck_number.toUpperCase().replace(/\s+/g, "") : c.containerNumber,
              containerType: c.containerType === "40 FT" && !c.containerNumber ? "Truck" : c.containerType,
            })}/>}
            {/* Loading / receiving route — defaulted from the booking, changeable per container via the Route & Location Master */}
            {source !== "local" && <div className="grid gap-3 sm:grid-cols-2">
              <BookingRouteFields side="loading" testId={`sales-loading-route-${index}`} className="grid gap-2" onModeChange={mode => patch(index, { loadingMode: mode })} shippingMode={c.loadingMode || order.shippingMode || (truckLoading ? "By Road" : "By Sea")}
                countryLabel={tt("sales_loading.loading_country", "Loading Country")} disabled={saving}
                value={{ countryId: c.loadingCountryId, countryName: c.loadingCountry, locationId: c.loadingLocationId, locationName: c.loadingPort }}
                onChange={leg => patch(index, { loadingCountryId: leg.countryId, loadingCountry: leg.countryName, loadingLocationId: leg.locationId, loadingPort: leg.locationName })}/>
              <BookingRouteFields side="receiving" testId={`sales-receiving-route-${index}`} className="grid gap-2" onModeChange={mode => patch(index, { receivingMode: mode })} shippingMode={c.receivingMode || order.shippingMode || (truckLoading ? "By Road" : "By Sea")}
                countryLabel={tt("sales_loading.received_country", "Receiving Country")} disabled={saving}
                value={{ countryId: c.receivedCountryId, countryName: c.receivedCountry, locationId: c.receivedLocationId, locationName: c.receivedPort }}
                onChange={leg => patch(index, { receivedCountryId: leg.countryId, receivedCountry: leg.countryName, receivedLocationId: leg.locationId, receivedPort: leg.locationName })}/>
            </div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold">{truckLoading ? tt("sales_loading.truck_container_no", "Truck / Container No. *") : tt("plrf.container_no_req", "Container Number *")}<Input autoComplete="off" required maxLength={160} value={c.containerNumber} onChange={e => patch(index, { containerNumber: e.target.value.toUpperCase() })} className={input}/></label>
              <label className="text-xs font-semibold">{tt("sales_loading.container_type", "Container Type")}<select value={c.containerType} onChange={e => patch(index, { containerType: e.target.value as Draft["containerType"] })} className={input}>{CONTAINER_TYPES.map(v => <option key={v} value={v}>{v === "Truck" ? tt("sales_loading.type_truck", "Truck") : v}</option>)}</select></label>
              {(Object.keys(operationalFields) as (keyof typeof operationalFields)[]).filter(k => {
                const mode = order.shippingMode.toLowerCase();
                if (["loadingCountry", "loadingPort", "receivedCountry", "receivedPort"].includes(k)) return source === "local";
                // with truck loading the Truck Registration picker above carries the truck, driver and mobile
                if (["driver", "vehicle", "driverMobile"].includes(k)) return !truckLoading && (mode.includes("road") || !mode);
                if (["flight", "awb"].includes(k)) return mode.includes("air") || !mode;
                if (k === "rail") return mode.includes("rail") || !mode;
                if (["shippingLine", "vessel", "bl", "voyage"].includes(k)) return mode.includes("sea") || !mode;
                return true;
              }).map(key => <label key={key} className="text-xs font-semibold">{tt(...operationalFields[key])}<Input type={key.endsWith("Date") ? "date" : "text"} required={key === "loadingDate"} value={c[key]} onChange={e => patch(index, { [key]: e.target.value })} className={input}/></label>)}
            </div>
            <LoadingPartiesFields value={c.parties ?? {}} tt={tt} onChange={parties => patch(index, { parties })}/>
            <div className="space-y-2 rounded-md bg-slate-50 p-3 dark:bg-slate-800">
              <p className="font-semibold">{tt("plrf.tab_goods_entry", "Goods Entry")}</p>
              {order.goods.map(g => {
                const balance = Math.max(0, g.quantity - (progress.loadedByLine.get(g.line) ?? 0));
                const item = c.items.find(it => it.line === g.line);
                const lineName = [g.goods, g.lot].filter(Boolean).join(" / ");
                return <div key={g.line} className="border-b border-slate-200 pb-2 dark:border-slate-700"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(item)} disabled={balance <= 0} onChange={() => toggleLine(index, g.line)}/>{lineName} <span className="text-slate-500">({balance} {g.unit})</span></label>
                  {item && <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">{([["quantity", "plrf.loading_qty_req", "Loading Quantity *"], ["gross", "sales_loading.gross", "Gross Weight (KG)"], ["net", "sales_loading.net", "Net Weight (KG)"]] as const).map(([key, k, name]) => <label key={key} className="text-xs font-semibold">{tt(k, name)}<Input required value={item[key]} type="number" inputMode="decimal" step="any" min="0.000001" max={key === "quantity" ? balance : undefined} onChange={e => patchItem(index, g.line, key, e.target.value)} className={input}/></label>)}</div>}
                </div>;
              })}
            </div>
            <label className="block text-xs font-semibold">{tt("plrf.loading_notes", "Loading Notes")}<textarea className={input} rows={2} maxLength={1000} value={c.remarks} onChange={e => patch(index, { remarks: e.target.value })}/></label>
            {containers.length > 1 && <Button type="button" variant="outline" size="sm" className="text-rose-600" onClick={() => setContainers(rows => rows.filter((_, i) => i !== index))}><Trash2 className="me-1 inline h-4 w-4"/>{tt("sales_loading.remove_container", "Remove Container")}</Button>}
          </fieldset>)}
          {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
          <div className="flex flex-wrap justify-between gap-3"><Button type="button" variant="outline" size="sm" disabled={saving || containers.length >= 30} onClick={() => setContainers(c => [...c, blank(order, truckLoading)])}><Plus className="h-4 w-4" aria-hidden="true"/>{tt("sales_loading.add_container", "Add Container")}</Button><Button type="submit" disabled={saving || progress.status === "loaded"} className="bg-emerald-700 text-white hover:bg-emerald-800">{saving ? tt("plrf.saving", "Saving…") : tt("plrf.save_loading", "Save Loading")}</Button></div>
        </form>;
  const steps: LoadingWorkflowStep[] = [
    { id: "bill", label: tt("plrf.tab_bill_entry", "Bill Entry"), heading: tt("plrf.panel_bill_ro", "Bill Details (Read Only)"), icon: FileText, content: bill, nextLabel: tt("plrf.next_parties", "Next: Parties") },
    { id: "parties", label: tt("plrf.tab_parties", "Parties"), heading: tt("plrf.panel_parties_ro", "Parties (Read Only)"), icon: Globe2, content: parties, nextLabel: tt("plrf.next_goods", "Next: Goods") },
    { id: "goods", label: tt("plrf.tab_goods_entry", "Goods Entry"), heading: tt("plrf.panel_goods_ro", "Goods Details (Read Only)"), icon: Package, content: goods, nextLabel: tt("plrf.next_loading", "Next: New Loading") },
    { id: "load", label: tt("plrf.tab_new_loading", "New Loading"), heading: tt("plrf.panel_new_loading", "New Loading Entry"), icon: Anchor, content: loading },
  ];
  // Compatible report adapter, populated only from the selected Sales Booking and Sales records.
  // It passes display data, not purchase identifiers or handlers.
  const recent = records[0];
  const routeRow = { form_data: { form: {
    loadingCountry: recent?.details.loadingCountry || order.loadingCountry, loadingPort: recent?.details.loadingPort || order.loadingPort,
    loadingDate: recent?.loading_date, receivedCountry: recent?.details.receivedCountry || order.receivedCountry,
    receivedPort: recent?.details.receivedPort || order.receivedPort, receivedDate: recent?.received_date,
  } } };
  const report = <>
    <LoadingWorkflowReport heading={tt("plrf.live_bl_report", "LIVE BL REPORT")} icon={ShieldCheck}>
      <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">{[field(tt("plrf.bill_ref_no", "Bill / Ref No"), order.bookingNo), field(tt("sales_loading.vessel", "Vessel Name"), recent?.details.vessel || order.vessel), field(tt("sales_loading.bl", "B/L Number"), recent?.details.bl || order.bl), field(tt("plrf.notify_party", "Notify Party"), recent?.details.notifyParty || order.notify),
        field(tt("plrf.importer", "Importer / Consignee"), recent?.details.consignee || order.customer),
        field(tt("plrf.exporter", "Exporter / Shipper"), recent?.details.shipper || order.shipper || order.supplier)]}</dl>
      <div className="overflow-x-auto"><LoadingReceivingCell row={routeRow} lang={lang}/></div>
    </LoadingWorkflowReport>
    <LoadingWorkflowReport heading={tt("plrf.goods_container", "GOODS & CONTAINER REPORT")} icon={Anchor} accent>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 dark:bg-slate-800"><tr>{[["common.date", "Date"], ["plrf.col_container", "Container"], ["cpb.loaded_qty", "Loaded Qty"]].map(([key, name]) => <Th scope="col" key={key} className="px-2 py-2 text-start">{tt(key, name)}</Th>)}</tr></thead><tbody className="divide-y">
        {records.length ? records.map(c => <tr key={c.id}><td className="px-2 py-2">{c.loading_date}</td><td className="px-2 py-2 font-mono font-bold">{c.container_number}</td><td className="px-2 py-2">{c.goods.map(g => `${g.quantity} ${g.unit || ""}`).join(" / ")}</td></tr>) : <tr><td colSpan={3} className="py-2 text-center text-slate-500">{tt("plrf.no_loading_yet", "No Loading Records Yet")}</td></tr>}
      </tbody></table></div>
    </LoadingWorkflowReport>
  </>;
  return <div data-testid="sales-loading-entry"><LoadingWorkflow heading={source === "local" ? tt("sales_loading.local_entry_title", "New Local Sales Loading Entry") : tt("sales_loading.entry_title", "New Sales Loading Entry")} bookingNo={order.bookingNo} backLabel={tt("plrf.back_to_dashboard", "Dashboard")} previousLabel={tt("common.back", "Back")} direction={direction} steps={steps} report={report} onBack={onBack}/></div>;
}
