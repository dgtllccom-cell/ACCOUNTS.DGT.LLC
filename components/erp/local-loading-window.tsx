"use client";

/**
 * One loading of a Local Purchase (owner's approved demo, 28-Dec-2026): a small entry on one side, the loading report on the other, which
 * says of every line whether it is written. First the kind of loading, then goods and date, the truck of the Truck Registration (or a new
 * one, saved there), and where it goes. "Save, finish later" keeps it yellow beside the bill: it counts for nothing until it is completed.
 * The rules and the API are the same as before (lib/loading/entry-model.ts, destination-stage).
 */
import "@/components/design/record-view.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { OptionMasterSelect } from "@/components/ui/option-master-select";
import { useTruckTypes } from "@/features/clearing-agent/components/truck-type-select";
import type { OptionKind } from "@/lib/master-data/option-masters-client";
import { translateValue } from "@/lib/i18n/table-values";
import { recordDay, recordQty as fig } from "@/components/design/record-view";
import { fetchWarehouses, type WarehouseRecord } from "@/features/warehouses/warehouse-api";
import { EXPORT_MODES, EXPORT_MODE_FIELDS, isLooseMobile, primaryContactOf, proportionalWeight, type ExportMode, type LoadingDestination } from "@/lib/loading/entry-model";
import type { LoadingKind, LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";

type Truck = { id: string; truck_number: string; truck_name?: string | null; truck_type?: string | null; registration_kind?: string | null; driver_name?: string | null; driver_display_name?: string | null; driver_mobile?: string | null; driver_display_mobile?: string | null; owner_mobile?: string | null; transport_company?: string | null; company_display_name?: string | null };
type To = "warehouse" | "customer" | "other" | "shift";
export type LoadingSave = { draft: boolean; entryId?: string; draftId?: string } & Record<string, unknown>;
export type LoadingBill = { no: string; goods: string; supplier: string; unit: string; gross: number; net: number };
export type LoadingWindowProps = { lang: string; bill: LoadingBill; booked: number; /** already loaded, without the entry that is open now */ loaded: number; saved?: LocalLoadingLine | null; onClose: () => void; onSave: (entry: LoadingSave) => Promise<string | null> };

const IC: Record<LoadingKind, string> = { warehouse: "M3 21V9l9-5 9 5v12M7 21v-8h10v8M7 17h10", truck: "M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", export: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", transit: "M5 19h9a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h9M16 0l3 3-3 3M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" };
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const today = () => { const d = new Date(), p = (x: number) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const permanent = (t: Truck) => t.registration_kind !== "temporary";
const driverOf = (t: Truck) => t.driver_display_name || t.driver_name || "", mobileOf = (t: Truck) => t.driver_display_mobile || t.driver_mobile || "", companyOf = (t: Truck) => t.company_display_name || t.transport_company || "";
const EMPTY = { truck_number: "", truck_name: "", truck_type: "", transport_company: "", driver_name: "", driver_mobile: "", owner_mobile: "" };
type W = (key: string, english: string) => string;
/** picked from Settings → Option Masters, "+ New" saves there (owner 31-Dec-2026) */
const MASTER: Partial<Record<keyof typeof EMPTY, OptionKind>> = { truck_name: "truck_name", truck_type: "truck_type", transport_company: "transport_company" };

function Warehouse({ w, label, list, value, not, onPick }: { w: W; label: string; list: WarehouseRecord[]; value: string; not?: string; onPick: (id: string) => void }) {
  const chosen = list.find((x) => x.id === value), cities = [...new Set(list.map((x) => x.city_name || x.country_name || ""))];
  return <><label>{label}<select className="in" value={value} onChange={(e) => onPick(e.target.value)}><option value="">{w("choose_warehouse", "Choose a warehouse")}</option>{cities.map((c) => <optgroup key={c} label={c || "—"}>{list.filter((x) => (x.city_name || x.country_name || "") === c && x.id !== not).map((x) => <option key={x.id} value={x.id}>{x.warehouse_name}</option>)}</optgroup>)}</select></label>
    {chosen && <div className="pk"><span><b><bdi>{chosen.warehouse_name}</bdi></b><small><bdi>{chosen.full_address || chosen.address || ""}</bdi></small></span>{chosen.city_name && <span className="tg b">{chosen.city_name}</span>}</div>}</>;
}

function TruckPicker({ w, lang, truck, onPick }: { w: W; lang: string; truck: Truck | null; onPick: (t: Truck | null) => void }) {
  const [tab, setTab] = useState<"all" | "perm" | "temp">("all"), [q, setQ] = useState(""), [list, setList] = useState<Truck[]>([]), [add, setAdd] = useState<(typeof EMPTY & { perm: boolean }) | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), { types } = useTruckTypes();
  useEffect(() => {
    if (truck || add) return;
    let live = true;
    const wait = setTimeout(() => { fetch(`/api/erp/master-data/trucks?selectable=true&limit=50&q=${encodeURIComponent(q.trim())}`, { cache: "no-store", credentials: "include" }).then((r) => r.json()).then((j) => { if (live) setList(Array.isArray(j?.trucks) ? j.trucks : []); }).catch(() => { if (live) setList([]); }); }, q ? 220 : 0);
    return () => { live = false; clearTimeout(wait); };
  }, [q, truck, add]);
  if (add) {
    const up = (k: keyof typeof EMPTY, v: string) => setAdd((now) => (now ? { ...now, [k]: v } : now)), registered = types.map((x) => ({ value: x.name_en, label: String(x[`name_${lang}`] || x.name_en) }));
    const FIELDS: Array<[keyof typeof EMPTY, string, boolean]> = [["truck_number", w("truck_no", "Truck no."), true], ["truck_name", w("truck_name", "Truck name"), true], ["truck_type", w("truck_type", "Truck type"), false], ["transport_company", w("transport_company", "Transport company"), false], ["driver_name", w("driver_name", "Driver name"), true], ["driver_mobile", w("driver_mobile", "Driver mobile"), true], ["owner_mobile", w("owner_phone", "Owner's phone"), false]];
    const save = async () => {
      const need = FIELDS.filter(([k, , must]) => must && !add[k].trim()).map(([, l]) => l);
      if (need.length) return setError(`${w("write_these", "Write")}: ${need.join(", ")}`);
      if (!isLooseMobile(add.driver_mobile)) return setError(w("bad_mobile", "Write a right mobile number."));
      setBusy(true); setError("");
      try {
        const { perm, ...body } = add;
        const res = await fetch("/api/erp/master-data/trucks", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, registration_kind: perm ? "permanent" : "temporary", status: "active" }) });
        const out = await res.json().catch(() => ({}));
        if (res.status === 409) return setError(w("truck_exists", "This truck no. is already in Truck Registration. Choose it from the list."));
        if (!res.ok) return setError(out?.error || w("not_saved", "It was not saved. Try again."));
        onPick({ ...body, registration_kind: perm ? "permanent" : "temporary", ...(out?.truck ?? {}) }); setAdd(null);
      } catch { setError(w("not_saved", "It was not saved. Try again.")); } finally { setBusy(false); }
    };
    return <div className="nw" data-testid="loading-new-truck"><h3>{w("new_truck", "New truck")}</h3><div className="sgm" style={{ marginBottom: 10 }}>{([[true, w("permanent", "Permanent")], [false, w("temporary", "Temporary")]] as const).map(([p, l]) => <button type="button" key={l} className={add.perm === p ? "on" : ""} aria-pressed={add.perm === p} onClick={() => setAdd({ ...add, perm: p })}>{l}</button>)}</div>
      <div className="g2">{FIELDS.map(([k, l, must]) => MASTER[k] ? <div key={k} className="ms"><OptionMasterSelect kind={MASTER[k]!} lang={lang} label={`${l}${must ? " *" : ""}`} value={add[k]} extra={k === "truck_type" ? registered : []} testId={`loading-new-${k}`} onChange={(v) => up(k, v)} /></div> : <label key={k}>{l}{must ? " *" : ""}<input className="in" dir="auto" value={add[k]} onChange={(e) => up(k, e.target.value)} /></label>)}</div>{error && <p className="er" role="alert">{error}</p>}
      <p style={{ margin: "9px 0", color: "#46607f", fontSize: 14.5 }}>{w("truck_saved_in", "It is saved in Truck Registration of the main menu.")}</p><div className="rw"><button type="button" className="add" disabled={busy} onClick={() => void save()}>{w("save_truck", "Save truck and use it")}</button><button type="button" className="plain" onClick={() => setAdd(null)}>{w("cancel", "Cancel")}</button></div></div>;
  }
  if (truck) return <div className="pk" data-testid="loading-truck"><span><b><bdi dir="ltr">{truck.truck_number}</bdi></b><small><bdi>{[truck.truck_name, driverOf(truck)].filter(Boolean).join(", ")}</bdi></small></span><button type="button" className="plain" onClick={() => onPick(null)}>{w("change", "Change")}</button></div>;
  const shown = list.filter((t) => tab === "all" || permanent(t) === (tab === "perm"));
  return <><div className="rw"><div className="sgm" style={{ flex: "1 1 250px" }}>{([["all", w("all", "All")], ["perm", w("permanent", "Permanent")], ["temp", w("temporary", "Temporary")]] as const).map(([k, l]) => <button type="button" key={k} className={tab === k ? "on" : ""} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div><button type="button" className="add" onClick={() => { setError(""); setAdd({ ...EMPTY, truck_number: shown.length ? "" : q.trim(), perm: tab !== "temp" }); }}>+ {w("new_truck", "New truck")}</button></div>
    <input aria-label={w("search_trucks", "Truck no., driver, mobile or company")} placeholder={w("search_trucks", "Truck no., driver, mobile or company")} className="in" style={{ marginTop: 9 }} value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="trl">{shown.map((t) => <button type="button" key={t.id} onClick={() => onPick(t)}><span><b><bdi dir="ltr">{t.truck_number}</bdi>{t.truck_name ? <>, <bdi>{t.truck_name}</bdi></> : null}</b><small><bdi>{[driverOf(t), mobileOf(t)].filter(Boolean).join(", ")}</bdi></small></span><span className={`tg ${permanent(t) ? "g" : "y"}`}>{permanent(t) ? w("permanent", "Permanent") : w("temporary", "Temporary")}</span></button>)}{!shown.length && <p>{w("no_truck", "No truck found. Press New truck.")}</p>}</div></>;
}

export function LocalLoadingWindow({ lang, bill, booked, loaded, saved, onClose, onSave }: LoadingWindowProps) {
  const s = useErpScreen("rv", lang), w: W = s.t, unit = bill.unit ? translateValue(s.lang, bill.unit) : "", free = Math.max(0, Math.round((booked - loaded) * 10000) / 10000);
  const dest = saved?.destination ?? null, kindOf = (): LoadingKind | "" => saved?.kind || "";
  const [f, setF] = useState(() => ({
    kind: kindOf(), date: saved?.date || today(), qty: saved ? String(saved.quantity) : free > 0 ? String(free) : "", from: "", fromName: saved?.from ?? "", wh: dest?.kind === "warehouse" && !dest.warehouse?.other ? dest.warehouse?.id ?? "" : "", whName: dest?.kind === "warehouse" ? dest.warehouse?.name ?? "" : "",
    to: (dest?.kind === "shift" ? "shift" : dest?.warehouse?.other ? "other" : "warehouse") as To, who: dest?.warehouse?.other ? dest.warehouse.name ?? "" : "", mobile: dest?.warehouse?.other ? dest.warehouse.mobile ?? "" : "", place: "", border: "",
    shiftTruck: dest?.shift?.toTruckNo ?? "", shiftMobile: dest?.shift?.toDriverMobile ?? "", mode: (dest?.export?.mode ?? "road") as ExportMode, fields: (dest?.export?.fields ?? {}) as Record<string, string>, remarks: "",
  }));
  const [truck, setTruck] = useState<Truck | null>(() => (saved?.truckNo ? { id: "", truck_number: saved.truckNo, truck_name: saved.truckName, driver_name: saved.driver, driver_mobile: saved.mobile, transport_company: saved.company, registration_kind: saved.registered ? "permanent" : "temporary" } : null));
  const [houses, setHouses] = useState<WarehouseRecord[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [copied, setCopied] = useState(false), root = useRef<HTMLDivElement>(null), closing = useRef(onClose);
  closing.current = onClose;
  const set = (p: Partial<typeof f>) => { setError(""); setF((x) => ({ ...x, ...p })); };
  useEffect(() => { let live = true; fetchWarehouses(s.lang).then((l) => { if (live) setHouses(l.filter((x) => x.is_active !== false)); }).catch(() => {}); return () => { live = false; }; }, [s.lang]);
  // the saved truck is read again from the register, so that its type, company and kind are the registered ones
  useEffect(() => { if (!saved?.truckNo) return; let live = true; fetch(`/api/erp/master-data/trucks?selectable=true&limit=5&q=${encodeURIComponent(saved.truckNo)}`, { cache: "no-store", credentials: "include" }).then((r) => r.json()).then((j) => { const t = (j?.trucks ?? []).find((x: Truck) => x.truck_number?.trim().toUpperCase() === saved.truckNo.trim().toUpperCase()); if (live && t) setTruck((now) => (now && !now.id ? t : now)); }).catch(() => {}); return () => { live = false; }; }, [saved?.truckNo]);
  useEffect(() => {
    const before = document.body.style.overflow; document.body.style.overflow = "hidden"; root.current?.querySelector<HTMLElement>("header button")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !(e.target as HTMLElement | null)?.closest?.(".ms, [data-radix-popper-content-wrapper]")) closing.current(); };
    window.addEventListener("keydown", key); return () => { document.body.style.overflow = before; window.removeEventListener("keydown", key); };
  }, []);

  const k = f.kind, q = Number(String(f.qty).replace(/,/g, "")) || 0, okQty = q > 0 && q <= free + 1e-9, house = houses.find((x) => x.id === f.wh), fromHouse = houses.find((x) => x.id === f.from), gross = proportionalWeight(q, booked, bill.gross), net = proportionalWeight(q, booked, bill.net);
  const toHouse = k === "warehouse" || (k === "truck" && f.to === "warehouse"), modeName = (m: ExportMode) => s.tGlobal(`lent.mode_${m}`, { sea: "By sea", road: "By road", train: "By train", air: "By air" }[m]), names: Record<LoadingKind, string> = { warehouse: w("kind_warehouse", "Warehouse to warehouse"), truck: w("kind_truck", "Truck loading"), export: w("kind_export", "Export"), transit: w("kind_transit", "Transit") };
  // the truck of the loading is the truck of an export by road: it is not asked twice
  const own: Record<string, string> = f.mode === "road" && truck ? { exportTruckNo: truck.truck_number, driverMobile: mobileOf(truck) } : {}, fields = { ...f.fields, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v)) }, specs = EXPORT_MODE_FIELDS[f.mode].filter((x) => !own[x.key]);
  const houseName = house?.warehouse_name || (f.wh ? f.whName : ""), housePhone = primaryContactOf(house?.contact_number) || house?.phone_number || "", fromName = fromHouse?.warehouse_name || f.fromName;
  const goes = toHouse ? houseName : k === "truck" ? (f.to === "shift" ? f.shiftTruck : [f.who, f.place].filter(Boolean).join(", ")) : k === "export" ? [fields.destinationCountry, fields.portOfUnloading, fields.toStation, fields.toAirport].filter(Boolean).join(", ") || modeName(f.mode) : k === "transit" ? [f.border, f.place].filter(Boolean).join(" → ") || f.who : "";
  // the server refuses a shift to the very truck being loaded: say so here, before Complete, instead of after it
  const sameTruck = k === "truck" && f.to === "shift" && Boolean(truck) && f.shiftTruck.replace(/\s+/g, "").toUpperCase() === String(truck?.truck_number ?? "").replace(/\s+/g, "").toUpperCase();
  type Line = [label: string, value: string, wrong?: string, optional?: boolean];
  const groups: Array<{ key: "lgo" | "ltk" | "lto"; title: string; icon: string; lines: Line[] }> = [
    { key: "lgo", title: w("loading", "Loading"), icon: IC.transit, lines: [[w("kind", "Kind"), k ? names[k] : ""], [w("date", "Date"), f.date ? recordDay(f.date) : ""], [w("quantity", "Quantity"), okQty ? `${fig(q)} ${unit}`.trim() : "", q > free ? `${w("only_left", "Only this much is left")}: ${fig(free)}` : ""], [w("gross", "Gross"), okQty && gross ? `${fig(gross)} kg` : "", "", true], [w("net", "Net"), okQty && net ? `${fig(net)} kg` : "", "", true]] },
    ...(k && k !== "warehouse" ? [{ key: "ltk" as const, title: w("truck_driver", "Truck and driver"), icon: IC.truck, lines: [[w("truck_no", "Truck no."), truck?.truck_number ?? ""], [w("truck_name", "Truck name"), truck?.truck_name ?? "", "", true], [w("truck_type", "Truck type"), truck?.truck_type ?? "", "", true], [w("perm_or_temp", "Permanent or temporary"), truck ? (permanent(truck) ? w("permanent", "Permanent") : w("temporary", "Temporary")) : ""], [w("driver", "Driver"), truck ? driverOf(truck) : "", "", Boolean(truck)], [w("mobile", "Mobile"), truck ? mobileOf(truck) : "", "", Boolean(truck)], [w("transport_company", "Transport company"), truck ? companyOf(truck) : "", "", true]] as Line[] }] : []),
    ...(k ? [{ key: "lto" as const, title: w("transfer_from_to", "Transfer from and to"), icon: IC.warehouse, lines: [
      ...(k === "warehouse" ? [[w("from_warehouse", "From warehouse"), fromName] as Line] : []),
      ...(toHouse ? [[w("to_warehouse", "To warehouse"), houseName], [w("warehouse_no", "Warehouse no."), house?.warehouse_code ?? "", "", true], [w("city", "City"), house?.city_name ?? "", "", true], [w("address", "Address"), house?.full_address || house?.address || "", "", true], [w("keeper", "Keeper"), house?.manager_name || house?.owner_name || "", "", true], [w("phone", "Phone"), housePhone, "", true]] as Line[]
        : k === "truck" && f.to === "shift" ? [[w("new_truck_no", "The other truck"), sameTruck ? "" : f.shiftTruck, sameTruck ? s.tGlobal("lent.err_same_truck", "The new truck must be a different truck.") : ""], [w("mobile", "Mobile"), isLooseMobile(f.shiftMobile) ? f.shiftMobile : ""]] as Line[]
          : k === "truck" ? [[f.to === "customer" ? w("customer", "Customer") : w("received_by", "Received by"), f.who], [w("place", "Place"), f.place, "", true], [w("mobile", "Mobile"), f.mobile, "", true]] as Line[]
            : k === "export" ? [[w("way", "Way"), modeName(f.mode)], ...specs.map((x) => [s.tGlobal(x.labelKey, x.key), fields[x.key] ?? "", "", !(x.key === "destinationCountry")] as Line)] as Line[]
              : [[w("border", "Border"), f.border], [w("last_place", "Last place"), f.place]] as Line[]),
    ] }] : []),
  ];
  const missing = groups.flatMap((g) => g.lines).filter(([, v, , optional]) => !v && !optional).length, ready = Boolean(k) && okQty && missing === 0, canDraft = Boolean(k) && okQty;
  const destination = (): LoadingDestination | undefined => !k ? undefined
    : toHouse ? (houseName ? { kind: "warehouse", warehouse: { id: f.wh, name: houseName, mobile: isLooseMobile(housePhone) ? housePhone : "" } } : undefined)
      : k === "truck" && f.to === "shift" ? { kind: "shift", shift: { toTruckNo: f.shiftTruck, toDriverMobile: f.shiftMobile, date: f.date } }
        : k === "export" ? { kind: "export", export: { mode: f.mode, fields } }
          : goes ? { kind: "warehouse", warehouse: { name: goes, mobile: isLooseMobile(f.mobile) ? f.mobile : "", other: true } } : undefined;
  const save = async (draft: boolean) => {
    if (busy || (draft ? !canDraft : !ready)) return;
    setBusy(true); setError("");
    const problem = await onSave({
      draft, ...(saved ? (saved.draft ? { draftId: saved.id } : { entryId: saved.id }) : {}), loadingKind: k, loadingDate: f.date, loadedQuantity: q, grossWeight: gross || undefined, netWeight: net || undefined, destination: destination(), remarks: f.remarks || undefined, fromWarehouse: k === "warehouse" ? fromName : undefined,
      ...(truck && k !== "warehouse" ? { truckId: truck.id && permanent(truck) ? truck.id : "", truckNo: truck.truck_number, truckName: truck.truck_name || undefined, driverName: driverOf(truck) || undefined, driverMobile: mobileOf(truck) || undefined, transportCompany: companyOf(truck) || undefined } : {}),
    });
    setBusy(false);
    if (problem) setError(problem);
  };
  const message = truck && k !== "warehouse" ? [`${bill.no}, ${recordDay(f.date)}`, `${bill.goods}: ${fig(q)} ${unit}${net ? `, ${fig(net)} kg` : ""}`, `${w("truck_no", "Truck no.")}: ${truck.truck_number}${truck.truck_name ? `, ${truck.truck_name}` : ""}`, `${w("driver", "Driver")}: ${[driverOf(truck), mobileOf(truck)].filter(Boolean).join(", ")}`, companyOf(truck) && `${w("transport_company", "Transport company")}: ${companyOf(truck)}`, goes && `${w("goes_to", "Goes to")}: ${[goes, toHouse ? house?.full_address : "", toHouse ? housePhone : f.mobile].filter(Boolean).join(", ")}`].filter(Boolean).join("\n") : "";
  const after = loaded + q, share = (x: number) => `${booked > 0 ? Math.max(0, Math.min(100, (x / booked) * 100)) : 0}%`;
  const others = useMemo(() => ([["warehouse", w("warehouse", "Warehouse")], ["customer", w("customer", "Customer")], ["other", w("other_place", "Other place")], ["shift", w("another_truck", "Another truck")]] as Array<[To, string]>), [w]);
  if (typeof document === "undefined") return null;
  return createPortal(<div ref={root} className="rv fw ld print:hidden" role="dialog" aria-modal="true" aria-label={w("new_loading", "New loading")} dir={s.dir} data-testid="local-loading">
    <header><button type="button" className="fk" onClick={onClose} aria-label={w("close", "Close")}>✕</button><h1>{saved ? w("loading", "Loading") : w("new_loading", "New loading")} · <bdi dir="ltr">{bill.no}</bdi></h1><span style={{ flex: 1 }} />
      {!(saved && !saved.draft) && <button type="button" className="fk yl" data-testid="loading-draft" disabled={!canDraft || busy} onClick={() => void save(true)}>{w("save_later", "Save, finish later")}</button>}<button type="button" className="fk pr" data-testid="loading-complete" disabled={!ready || busy} onClick={() => void save(false)}>{busy ? w("saving", "Saving…") : w("complete", "Complete")}</button></header>
    <div className="sp2"><div className="en">
      <h2>1. {w("which_loading", "Which loading?")}</h2><div className="kd">{(Object.keys(IC) as LoadingKind[]).map((x) => <button type="button" key={x} data-testid={`loading-kind-${x}`} className={k === x ? "on" : ""} aria-pressed={k === x} onClick={() => set({ kind: x })}><Icon d={IC[x]} /><b>{names[x]}</b></button>)}</div>
      {k && <><h2>2. {w("goods_date", "Goods and date")}</h2><div className="g2"><label>{w("date", "Date")}<input type="date" className="in" value={f.date} onChange={(e) => set({ date: e.target.value })} /></label><label>{unit || w("quantity", "Quantity")}, {w("up_to", "up to")} <bdi dir="ltr">{fig(free)}</bdi><input type="number" min="0" step="any" className="in" data-testid="loading-qty" value={f.qty} onChange={(e) => set({ qty: e.target.value })} /></label><label>{w("gross_kg", "Gross (kg)")}<input className="in" readOnly value={gross ? fig(gross) : "—"} /></label><label>{w("net_kg", "Net (kg)")}<input className="in" readOnly value={net ? fig(net) : "—"} /></label></div></>}
      {k === "warehouse" && <><h2>3. {w("from_which", "From which warehouse?")}</h2><Warehouse w={w} label={w("from", "From")} list={houses} value={f.from} not={f.wh} onPick={(from) => set({ from, fromName: "" })} /><h2>4. {w("to_which", "To which warehouse?")}</h2><Warehouse w={w} label={w("to", "To")} list={houses} value={f.wh} not={f.from} onPick={(wh) => set({ wh })} /></>}
      {k && k !== "warehouse" && <><h2>3. {w("truck_driver", "Truck and driver")}</h2><TruckPicker w={w} lang={s.lang} truck={truck} onPick={(t) => { setError(""); setTruck(t); }} /></>}
      {k === "truck" && <><h2>4. {w("to_whom", "Transfer to whom, and where?")}</h2><div className="sgm" style={{ marginBottom: 9 }}>{others.map(([x, l]) => <button type="button" key={x} className={f.to === x ? "on" : ""} aria-pressed={f.to === x} onClick={() => set({ to: x })}>{l}</button>)}</div>
        {f.to === "warehouse" ? <Warehouse w={w} label={w("warehouse", "Warehouse")} list={houses} value={f.wh} onPick={(wh) => set({ wh })} />
          : f.to === "shift" ? <div className="g2"><label>{w("new_truck_no", "The other truck")}<input className="in" value={f.shiftTruck} onChange={(e) => set({ shiftTruck: e.target.value })} /></label><label>{w("driver_mobile", "Driver mobile")}<input className="in" value={f.shiftMobile} onChange={(e) => set({ shiftMobile: e.target.value })} /></label></div>
            : <div className="g2"><label>{f.to === "customer" ? w("customer", "Customer") : w("received_by", "Received by")}<input className="in" data-testid="loading-who" value={f.who} onChange={(e) => set({ who: e.target.value })} /></label><label>{w("mobile", "Mobile")}<input className="in" value={f.mobile} onChange={(e) => set({ mobile: e.target.value })} /></label><label className="fu">{w("place_address", "Place or address")}<input className="in" value={f.place} onChange={(e) => set({ place: e.target.value })} /></label></div>}</>}
      {k === "export" && <><h2>4. {w("where_export", "Where is it exported?")}</h2><div className="g2"><label className="fu">{w("way", "Way")}<select className="in" value={f.mode} onChange={(e) => set({ mode: e.target.value as ExportMode })}>{EXPORT_MODES.map((m) => <option key={m} value={m}>{modeName(m)}</option>)}</select></label>{specs.map((x) => <label key={x.key}>{s.tGlobal(x.labelKey, x.key)}<input className="in" data-testid={`loading-export-${x.key}`} value={f.fields[x.key] ?? ""} onChange={(e) => set({ fields: { ...f.fields, [x.key]: e.target.value } })} /></label>)}</div></>}
      {k === "transit" && <><h2>4. {w("kind_transit", "Transit")}</h2><div className="g2"><label>{w("border", "Border")}<input className="in" value={f.border} onChange={(e) => set({ border: e.target.value })} /></label><label>{w("last_place", "Last place")}<input className="in" value={f.place} onChange={(e) => set({ place: e.target.value })} /></label></div></>}
      {k && <label style={{ marginTop: 12 }}>{w("remarks", "Remarks")}<input className="in" value={f.remarks} onChange={(e) => set({ remarks: e.target.value })} /></label>}
    </div>
    <div className="lv"><div className="sheet"><div className="hd"><div><h2>{w("live_report", "Loading report, live")}</h2><p><bdi>{[bill.goods, bill.supplier].filter(Boolean).join(" · ")}</bdi></p></div></div>
      {error ? <div className="vd no" role="alert">{error}</div> : <div className={`vd ${ready ? "ok" : "no"}`} role="status" data-testid="loading-verdict">{!k ? w("choose_kind", "Choose which loading it is.") : ready ? `✓ ${w("all_written", "Everything is written. You can complete it.")}` : `${w("still_missing", "Still missing")}: ${missing}`}</div>}
      <div className="lf">{([[w("this_loading", "This loading"), fig(q), unit], [w("gross", "Gross"), gross ? fig(gross) : "—", "kg"], [w("net", "Net"), net ? fig(net) : "—", "kg"], [w("left_after_this", "Left after this"), fig(Math.max(0, booked - after)), unit]] as const).map(([l, v, u]) => <div key={l}><span>{l}</span><b><bdi dir="ltr">{v}</bdi></b><small>{u}</small></div>)}</div>
      <div className="lk">{groups.map((g) => { const top = g.key === "ltk" ? truck && [truck.truck_number, [driverOf(truck), mobileOf(truck)].filter(Boolean).join(", ")] : g.key === "lto" && goes ? [goes, k ? names[k] : ""] : null;
        return <section key={g.key} className={g.key}><header><Icon d={g.icon} />{g.title}</header>{top && <div className="top"><b><bdi>{top[0]}</bdi></b>{g.key === "ltk" && truck && <span className={`tg ${permanent(truck) ? "g" : "y"}`}>{permanent(truck) ? w("permanent", "Permanent") : w("temporary", "Temporary")}</span>}<small><bdi>{top[1]}</bdi></small></div>}<div className="ls">{g.lines.map(([a, v, wrong, optional]) => <div key={a} className={`ln ${v || optional ? "" : "m"}`}><i>{v ? "✓" : optional ? "" : "✕"}</i><span>{a}</span><b><bdi>{v || wrong || (optional ? w("not_given", "Not given") : w("not_written_yet", "Not written"))}</bdi></b></div>)}</div></section>; })}</div>
      {message && <section className="sc"><div className="hrow"><h2>{w("message_for", "Message for the driver or warehouse")}</h2><button type="button" className="plain" onClick={() => { void navigator.clipboard?.writeText(message).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }, () => {}); }}>{copied ? `${w("copied", "Copied")} ✓` : w("copy_message", "Copy message")}</button></div><pre className="msg" dir="auto">{message}</pre></section>}
      <section className="sc"><h2>{w("bill_with_this", "The bill, with this loading")}</h2><div className="stk" style={{ height: 26 }}><i style={{ width: share(loaded), background: "#15803d" }} /><i style={{ width: share(Math.min(q, free)), background: "#f59e0b" }} /></div><div className="cg">{([[w("booked", "Booked"), booked], [w("loaded_before", "Loaded before (green)"), loaded], [w("this_loading_y", "This loading (yellow)"), q], [w("left", "Left"), Math.max(0, booked - after)]] as const).map(([l, v]) => <div className="kv2" key={l}><span>{l}</span><b><bdi dir="ltr">{fig(v)}</bdi></b></div>)}</div></section>
    </div></div></div>
  </div>, document.body);
}

/** Saves one local loading; the answer is what went wrong, or null. */
export async function saveLocalLoading(purchaseId: string, entry: LoadingSave, failed: string): Promise<string | null> {
  try {
    const res = await fetch("/api/erp/purchases/local-purchase/destination-stage", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purchaseId, stage: "loading", loadingEntry: entry }) });
    const out = await res.json().catch(() => ({}));
    return res.ok && out?.ok ? null : out?.error?.message || failed;
  } catch { return failed; }
}
