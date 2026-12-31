"use client";

/**
 * LoadingEntryPanel — the ONE "New Loading Entry" side panel shared by Local Purchase Loading, Purchase Booking
 * Loading and Sales Local Loading. Presentation + local form state only: each module keeps its own save endpoint,
 * quantity rule and row locking and plugs in through `onSubmit`. All rules live in lib/loading/entry-model.ts.
 *
 * Plain fixed overlay on purpose (NOT role="dialog": app/design-system.css forces max-height/min-height on every
 * role=dialog). Same behaviour as the branch-rules drawer / A4 viewer: Esc closes, body scroll is locked, a click on
 * the backdrop does NOT close (no data loss) — only the X or Cancel do. It opens from the inline-end edge and mirrors
 * in RTL languages.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { fetchOptionMasters } from "@/lib/master-data/option-masters-client";
import { Check, Globe, Plane, Repeat, Ship, Train, Truck, Warehouse, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useOptionMasters } from "@/lib/master-data/option-masters-client";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { fetchWarehouses, type WarehouseRecord } from "@/features/warehouses/warehouse-api";
import {
  EXPORT_MODES,
  EXPORT_MODE_FIELDS,
  blankEntryValues,
  destinationReference,
  normalizeEntryValues,
  normalizeTruckNo,
  parseNumber,
  primaryContactOf,
  proportionalWeight,
  remainingOf,
  shiftTargetOf,
  sortNewestFirst,
  stockStatusOf,
  truckBoard,
  truckKindOf,
  validateLoadingEntry,
  type ExportMode,
  type LoadingDestinationKind,
  type LoadingEntryValues,
  type PanelEntry,
  type StockStatus,
} from "@/lib/loading/entry-model";

export type LoadingEntryPanelProps = {
  open: boolean;
  onClose: () => void;
  lang?: string;
  header: { billNo: string; goodsName?: string; unit?: string };
  /** booked quantity of the bill; remaining = booked − loaded */
  booked: number;
  loaded: number;
  /** already-saved entries of THIS bill (right column) */
  entries: PanelEntry[];
  defaults?: Partial<LoadingEntryValues>;
  /** bill totals (kg) for the proportional gross/net pre-fill */
  billWeights?: { gross: number; net: number };
  /** several goods lines: the quantity cap then follows the selected line's `remaining` */
  goodsOptions?: Array<{ key: string; label: string; remaining: number }>;
  showPaymentNote?: boolean;
  submitting?: boolean;
  /** server refusal text from the parent (shown in the red box, data-testid="lent-error") */
  error?: string | null;
  closeOnSuccess?: boolean;
  /** Purchase loading: the export details (container, B/L, ports…) are optional — the Sale completes them later. */
  exportDetailsOptional?: boolean;
  /** Edit of a saved entry: replaces the "New Loading Entry" title. */
  titleText?: string;
  /**
   * Local Purchase / Local Sales truck entry (owner 23-Dec-2026): laid out like Purchase Booking's "New Loading — By Road"
   * form — Step 1 = truck (By Road), Step 2 = load, destination and remarks. Same fields, same rules, same save.
   */
  stepped?: boolean;
  onSubmit: (values: LoadingEntryValues) => Promise<{ ok: true } | { ok: false; error: string }>;
};

type RegisteredTruck = { id: string; truck_number: string; truck_name?: string | null; driver_name?: string | null; driver_mobile?: string | null };

const OTHER = "__other__";
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const cardCls = "rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800/60";
const captionCls = "mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400";
const SECTION_TONES = {
  blue: "bg-blue-600 text-white",
  amber: "bg-amber-500 text-white",
  emerald: "bg-emerald-600 text-white",
  slate: "bg-slate-500 text-white",
} as const;

/** Numbered section heading: a coloured badge, the title and an optional "(optional)" tag. */
function SectionTitle({ n, title, tone, optional }: { n?: string; title: string; tone: keyof typeof SECTION_TONES; optional?: string }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-xs font-black uppercase tracking-wide text-slate-800 dark:border-slate-700 dark:text-slate-100">
      {n && <span aria-hidden="true" className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-black", SECTION_TONES[tone])}>{n}</span>}
      <span>{title}</span>
      {optional && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold normal-case tracking-normal text-slate-500 dark:bg-slate-700 dark:text-slate-300">{optional}</span>}
    </h3>
  );
}
/** Registered (Truck Master) vs Temporary (typed in, to be confirmed) — shown beside every truck number. */
function TruckKindBadge({ registered, s }: { registered: boolean; s: { t: (k: string, f: string) => string } }) {
  return (
    <span data-testid={registered ? "lent-truck-badge-registered" : "lent-truck-badge-temporary"}
      className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold", registered ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" : "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200")}>
      {registered ? s.t("truck_badge_registered", "Registered truck") : s.t("truck_badge_temp", "Temporary truck")}
    </span>
  );
}
const labelCls = "mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300";
const fieldCls = "h-9 rounded-lg text-xs";
const selectCls = "h-9 w-full rounded-lg border border-input/90 bg-card/80 px-2 text-xs shadow-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-slate-800";

const DEST_CARDS: Array<{ kind: LoadingDestinationKind; Icon: typeof Warehouse; title: [string, string]; sub: [string, string]; testId: string }> = [
  { kind: "warehouse", Icon: Warehouse, title: ["dest_warehouse", "Warehouse"], sub: ["dest_warehouse_sub", "Name and mobile"], testId: "lent-dest-warehouse" },
  { kind: "shift", Icon: Repeat, title: ["dest_shift", "Shift to another truck"], sub: ["dest_shift_sub", "Old truck becomes empty"], testId: "lent-dest-shift" },
  { kind: "export", Icon: Globe, title: ["dest_export", "Export"], sub: ["dest_export_sub", "Sea, road, train, air"], testId: "lent-dest-export" },
];
const MODE_ICON: Record<ExportMode, typeof Ship> = { sea: Ship, road: Truck, train: Train, air: Plane };
const MODE_LABEL: Record<ExportMode, [string, string]> = {
  sea: ["mode_sea", "By sea"], road: ["mode_road", "By road"], train: ["mode_train", "By train"], air: ["mode_air", "By air"],
};
const STATUS_LABEL: Record<StockStatus, [string, string]> = {
  loaded: ["st_loaded", "Loaded"], in_transit: ["st_in_transit", "In transit"], at_port: ["st_at_port", "At port"], in_warehouse: ["st_in_warehouse", "In warehouse"],
};

type RegistryTruck = { truck_name?: string | null; registration_kind?: string | null; id: string; truck_number: string; truck_type?: string | null; transport_company?: string | null; driver_name?: string | null; driver_mobile?: string | null };

/** Search the central Truck Registration (same list the Truck Registration page keeps) and pick one truck. Read-only lookup. */
function RegisteredTruckSearch({ label, placeholder, emptyText, kindLabel, onPick }: { label: string; placeholder: string; emptyText: string; kindLabel: (kind: string) => string; onPick: (t: RegistryTruck) => void }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<RegistryTruck[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string>("");
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await fetch(`/api/erp/master-data/trucks?selectable=true&limit=25&q=${encodeURIComponent(q.trim())}`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (live) setRows(Array.isArray(j?.trucks) ? j.trucks : []);
      } catch { if (live) setRows([]); }
      finally { if (live) setBusy(false); }
    }, 220);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);
  return (
    <div className="mb-3" data-testid="lent-registered-truck">
      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <Input dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} data-testid="lent-registered-truck-q" />
      <div className="mt-1.5 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700">
        {!busy && rows.length === 0 ? <p className="px-3 py-2 text-[11px] text-slate-500">{emptyText}</p> : null}
        {rows.map((t) => (
          <button key={t.id} type="button" data-testid="lent-registered-truck-row" onClick={() => { setPicked(t.id); onPick(t); }}
            className={`flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-start text-xs last:border-0 hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800 ${picked === t.id ? "bg-blue-50 dark:bg-blue-950/40" : ""}`}>
            <span><b className="font-mono" dir="ltr">{t.truck_number}</b>{t.transport_company ? <span className="ms-1 text-slate-500">· {t.transport_company}</span> : null}{t.driver_name ? <span className="ms-1 text-slate-500">· {t.driver_name}</span> : null}</span>
            <span data-testid="lent-registered-truck-kind" className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${t.registration_kind === "temporary" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{kindLabel(t.registration_kind === "temporary" ? "temporary" : "permanent")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function LoadingEntryPanel(props: LoadingEntryPanelProps) {
  if (!props.open) return null;
  return <PanelBody {...props} />;
}
export default LoadingEntryPanel;

function Field({ label, hint, required, error, errorId, htmlFor, className, children }: {
  label: string; hint?: string; required?: boolean; error?: string; errorId?: string; htmlFor: string; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className={labelCls}>{label}{required ? " *" : ""}{hint ? ` ${hint}` : ""}</label>
      {children}
      {error ? <p role="alert" data-testid={errorId} className="mt-1 text-[11px] font-medium text-red-600">{error}</p> : null}
    </div>
  );
}

function PanelBody(props: LoadingEntryPanelProps) {
  const { onClose, header, booked, loaded, entries, billWeights, goodsOptions, defaults } = props;
  const closeOnSuccess = props.closeOnSuccess ?? true;
  const s = useErpScreen("lent", props.lang);
  const { options: truckNames } = useOptionMasters("truck_name");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const panelRef = useRef<HTMLElement>(null);
  const truckRef = useRef<HTMLInputElement>(null);
  const unit = header.unit ?? "";
  const withUnit = (n: number) => `${fmt(n)}${unit ? ` ${unit}` : ""}`;

  const remainingTotal = remainingOf(booked, loaded);

  // Proportional gross/net pre-fill (blank when the bill has no weights). Primitives only, so an inline `billWeights`
  // object from the parent never re-seeds the form.
  const billGross = billWeights?.gross;
  const billNet = billWeights?.net;
  const weightsFor = (qty: number) => {
    if (billGross === undefined || billNet === undefined) return null;
    const text = (n: number) => (n > 0 ? n.toFixed(2) : "");
    return { grossWeight: text(proportionalWeight(qty, booked, billGross)), netWeight: text(proportionalWeight(qty, booked, billNet)) };
  };
  const seedFor = (max: number) => ({ quantity: max > 0 ? String(max) : "", ...(weightsFor(max) ?? {}) });
  const seedRef = useRef(seedFor);
  seedRef.current = seedFor;

  const [values, setValues] = useState<LoadingEntryValues>(() => {
    const goodsKey = defaults?.goodsKey ?? (goodsOptions?.length ? (goodsOptions.find((g) => g.remaining > 0) ?? goodsOptions[0]).key : undefined);
    const max = goodsOptions?.length ? (goodsOptions.find((g) => g.key === goodsKey)?.remaining ?? 0) : remainingTotal;
    const freeTextWarehouse = !!defaults?.warehouseName && !defaults.warehouseId;
    return blankEntryValues(todayIso(), { ...seedFor(max), goodsKey, ...(freeTextWarehouse ? { warehouseOther: true } : {}), ...defaults });
  });
  const maxQty = goodsOptions?.length ? (goodsOptions.find((g) => g.key === values.goodsKey)?.remaining ?? 0) : remainingTotal;

  const [qtyDirty, setQtyDirty] = useState(defaults?.quantity !== undefined);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [whQuery, setWhQuery] = useState("");
  const [trucks, setTrucks] = useState<RegisteredTruck[]>([]);
  // Quantity Name master (the list Purchase / Sales Booking use). The bill's own unit is always listed so an older free-text unit still shows.
  const [masterNames, setMasterNames] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchOptionMasters("quantity_name").then((rows) => { if (alive) setMasterNames(rows.map((r) => r.name).filter(Boolean)); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const quantityNames = useMemo(() => (header.unit && !masterNames.includes(header.unit) ? [header.unit, ...masterNames] : masterNames.length ? masterNames : header.unit ? [header.unit] : []), [masterNames, header.unit]);

  // Until the user types a quantity, keep it at "everything that is left" (and its proportional weights) as the bill refreshes.
  useEffect(() => {
    if (qtyDirty) return;
    const seed = seedRef.current(maxQty);
    setValues((v) => (v.quantity === seed.quantity && (!("grossWeight" in seed) || (v.grossWeight === seed.grossWeight && v.netWeight === seed.netWeight)) ? v : { ...v, ...seed }));
  }, [maxQty, qtyDirty, booked, billGross, billNet]);

  // Master data is a convenience: a failed fetch is ignored and manual entry always works.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const rows = await fetchWarehouses(s.lang);
        if (alive) setWarehouses(rows.filter((w) => w.is_active !== false));
      } catch { /* manual entry */ }
    })();
    return () => { alive = false; };
  }, [s.lang]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/erp/master-data/trucks?selectable=true&limit=200");
        const json = res.ok ? await res.json() : null;
        if (alive && Array.isArray(json?.trucks)) setTrucks((json.trucks as RegisteredTruck[]).filter((t) => t?.id && t.truck_number));
      } catch { /* manual entry */ }
    })();
    return () => { alive = false; };
  }, []);

  // Esc closes, the page behind does not scroll, focus goes to the first field and back to the opener.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    truckRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  // Purchase loading (the callers that make export details optional): the truck is the user's choice and a warehouse
  // destination needs only the warehouse itself (its account / code) — no mobile to type.
  const purchaseLoading = Boolean(props.exportDetailsOptional);
  const validation = useMemo(() => validateLoadingEntry(values, {
    remaining: maxQty, exportOptional: purchaseLoading, truckOptional: purchaseLoading, warehouseMobileOptional: purchaseLoading,
  }), [values, maxQty, purchaseLoading]);
  const errorOf = (key: string, live = false): string | undefined => {
    const k = validation.errors[key];
    if (!k || !(showErrors || live)) return undefined;
    return s.tGlobal(k, k).replace("{max}", fmt(maxQty));
  };
  const invalid = (key: string, live = false) => (errorOf(key, live) ? true : undefined);

  const set = <K extends keyof LoadingEntryValues>(key: K, value: LoadingEntryValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const setExportField = (key: string, value: string) => setValues((v) => ({ ...v, exportFields: { ...v.exportFields, [key]: value } }));

  const onQuantity = (raw: string) => {
    setQtyDirty(true);
    setValues((v) => ({ ...v, quantity: raw, ...(weightsFor(parseNumber(raw)) ?? {}) }));
  };

  // Purchase loading: first choose — no truck · temporary (Arzi) truck typed by hand · permanent truck from Truck Registration.
  const [truckMode, setTruckModeState] = useState<"temporary" | "permanent">(() => (values.truckNo && !values.truckId ? "temporary" : "permanent"));
  const setTruckMode = (m: "temporary" | "permanent") => {
    setTruckModeState(m);
    if (m !== "temporary") setValues((v) => ({ ...v, truckId: undefined, truckNo: "", truckName: "", driverName: "", driverMobile: "" }));
  };
  const pickRegisteredTruck = (t: RegistryTruck) => {
    // Same as the registered-truck select: the registered truck's id plus its number / driver / mobile.
    setValues((v) => ({
      ...v, truckId: t.id, truckNo: t.truck_number, truckName: t.truck_name || [t.truck_type, t.transport_company].filter(Boolean).join(" · "),
      driverName: t.driver_name ?? "", driverMobile: t.driver_mobile ?? "",
    }));
  };

  const pickTruck = (truckId: string) => {
    const t = trucks.find((x) => x.id === truckId);
    if (!t) { set("truckId", undefined); return; }
    setValues((v) => ({
      ...v, truckId: t.id, truckNo: t.truck_number, truckName: t.truck_name ?? "",
      driverName: t.driver_name ?? "", driverMobile: t.driver_mobile ?? "",
    }));
  };

  const pickWarehouse = (value: string) => {
    if (value === OTHER) { setValues((v) => ({ ...v, warehouseOther: true, warehouseId: "", warehouseName: "" })); return; }
    const w = warehouses.find((x) => x.id === value);
    if (!w) { setValues((v) => ({ ...v, warehouseOther: false, warehouseId: "", warehouseName: "", warehouseMobile: "" })); return; }
    setValues((v) => ({
      ...v, warehouseOther: false, warehouseId: w.id, warehouseName: w.warehouse_name,
      warehouseMobile: primaryContactOf(w.contact_number) || primaryContactOf(w.phone_number),
    }));
  };

  const resetForm = () => {
    setQtyDirty(false);
    setShowErrors(false);
    setValues(blankEntryValues(todayIso(), { ...defaults, ...seedFor(maxQty), goodsKey: values.goodsKey }));
  };

  const failedFields = () => panelRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  const submit = async () => {
    if (busy || props.submitting) return;
    setShowErrors(true);
    if (!validation.ok) {
      // stepped form: a truck error is on Step 1 — go back there so it is visible
      if (stepped && (errorOf("truckNo") || errorOf("driverMobile"))) setStep(1);
      setTimeout(failedFields, 0);
      return;
    }
    setBusy(true);
    setServerError(null);
    try {
      const res = await props.onSubmit(normalizeEntryValues(values));
      if (res.ok) { if (closeOnSuccess) onClose(); else resetForm(); }
      else setServerError(res.error || s.t("err_generic", "The loading could not be recorded. Please try again."));
    } catch {
      setServerError(s.t("err_generic", "The loading could not be recorded. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  // Entries recorded without a truck (purchase loading straight to a warehouse / export list) are not a truck on the board.
  const board = useMemo(() => truckBoard(entries).filter((c) => c.truckNo && c.truckNo !== "—" && c.truckNo !== "-"), [entries]);
  const newestFirst = useMemo(() => sortNewestFirst(entries), [entries]);
  const shownError = serverError || props.error || null;
  const pickedWarehouse = values.warehouseOther ? undefined : warehouses.find((w) => w.id === values.warehouseId);
  const shownWarehouses = useMemo(() => {
    const q = whQuery.trim().toLowerCase();
    if (!q) return warehouses;
    return warehouses.filter((w) => w.id === values.warehouseId || [w.warehouse_name, w.warehouse_code, w.area_name, w.city_name, w.full_address].some((x) => String(x ?? "").toLowerCase().includes(q)));
  }, [warehouses, whQuery, values.warehouseId]);
  const whSelectValue = values.warehouseOther ? OTHER : warehouses.some((w) => w.id === values.warehouseId) ? values.warehouseId : "";
  const exportSpecs = EXPORT_MODE_FIELDS[values.exportMode];
  const title = props.titleText || s.t("title", "New Loading Entry");
  const stepped = Boolean(props.stepped);
  const [step, setStep] = useState<1 | 2>(1);
  const showStep1 = !stepped || step === 1;
  const showStep2 = !stepped || step === 2;
  const loadedPct = booked > 0 ? Math.min(100, Math.max(0, (loaded / booked) * 100)) : 0;
  const saving = busy || !!props.submitting;

  const renderDestinationLine = (e: PanelEntry) => {
    const d = e.destination;
    if (!d) return null;
    if (d.kind === "warehouse") {
      const w = d.warehouse;
      return (
        <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
          <Warehouse aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>{s.t("to_warehouse", "To warehouse")}: <b>{w?.name || "—"}</b>{w?.mobile ? ` · ${w.mobile}` : ""}</span>
        </p>
      );
    }
    if (d.kind === "shift") {
      const sh = d.shift;
      return (
        <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
          <Repeat aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>{s.t("shifted_to", "Shifted to")} <b>{sh?.toTruckNo || "—"}</b>{sh?.toTruckName ? ` (${sh.toTruckName})` : ""}{sh?.toDriverMobile ? ` · ${sh.toDriverMobile}` : ""}</span>
        </p>
      );
    }
    const mode = d.export?.mode;
    const ref = destinationReference(d);
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
        <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <span>
          {s.t("export_by", "Export — {mode}").replace("{mode}", mode ? s.t(...MODE_LABEL[mode]) : "")}
          {ref ? <> · <b className="font-mono">{ref}</b></> : null}
        </span>
      </p>
    );
  };

  return (
    <div
      dir={s.dir}
      data-testid="lent-overlay"
      className="fixed inset-0 z-50 flex justify-end overflow-hidden bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <aside
        ref={panelRef}
        role="region"
        aria-label={title}
        dir={s.dir}
        data-testid="lent-panel"
        className="flex h-full w-full max-w-[1200px] flex-col border-s border-slate-200 bg-slate-50 text-slate-900 shadow-2xl animate-in slide-in-from-right rtl:slide-in-from-left duration-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md">
              <Truck aria-hidden="true" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className={cn("text-sm font-bold", !stepped && "truncate")}>{title}</h2>
              <p className={cn("text-[11px] text-slate-500 dark:text-slate-400", !stepped && "truncate")}>
                {[header.billNo, header.goodsName].filter(Boolean).join(" · ")}
                {" · "}{s.t("remaining", "remaining")}{" "}
                <span data-testid="lent-remaining" className="font-bold text-red-600">{withUnit(remainingTotal)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="lent-close"
            aria-label={s.tGlobal("common.close", "Close")}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </header>

        {/* Body: form (start) + trucks / entries (end) */}
        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-2 lg:grid-rows-1 lg:overflow-hidden">
          <form onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate className="space-y-3 p-4 lg:h-full lg:overflow-y-auto">
            {stepped && (
              /* Purchase Booking "New Loading" look: step heading, bill, Contract / Loaded / Remaining and progress, entry counter */
              <section data-testid="lent-step-banner" className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-black uppercase tracking-widest text-emerald-800 dark:text-emerald-100">
                    {step === 1 ? s.tGlobal("plr.step1", "New Loading (Step 1 of 2)") : s.tGlobal("plr.step2", "New Loading (Step 2 of 2)")}
                  </h3>
                  <span data-testid="lent-step-badge" className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-white">
                    {step === 1 ? s.tGlobal("plr.step_1_of_2", "Step 1/2") : s.t("step_2_of_2", "Step 2/2")}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-semibold text-emerald-700/80 dark:text-emerald-200/80">
                  {step === 1 ? s.t("step1_desc_road", "Enter the truck details (By Road).") : s.t("step2_desc_road", "Enter the load, destination and remarks.")}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-2.5 dark:border-emerald-500/20">
                  <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-black text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300" dir="ltr">{header.billNo}</span>
                  {header.goodsName ? <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{header.goodsName}</span> : null}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div>
                    <div className="font-bold uppercase text-slate-500">{s.tGlobal("plr.contract_qty", "Contract Qty")}</div>
                    <div className="font-mono font-black text-slate-800 dark:text-slate-100" dir="ltr">{fmt(booked)}</div>
                  </div>
                  <div>
                    <div className="font-bold uppercase text-emerald-700">{s.tGlobal("plr.loaded_qty", "Loaded Qty")}</div>
                    <div className="font-mono font-black text-emerald-700" dir="ltr">{fmt(loaded)}</div>
                  </div>
                  <div>
                    <div className="font-bold uppercase text-amber-700">{s.tGlobal("plr.remaining_qty", "Remaining")}</div>
                    <div className="font-mono font-black text-amber-700" dir="ltr">{fmt(remainingTotal)}</div>
                  </div>
                </div>
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-slate-500">
                    <span>{s.tGlobal("plr.loading_progress", "Loading Progress")}</span>
                    <span className="font-mono" dir="ltr">{loadedPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white dark:bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${loadedPct}%` }} />
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                  {s.tGlobal("plr.entry_counter", "Entry")} <b>#{entries.length + 1}</b>
                  <span className="ms-1 font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                    ({entries.length} {s.tGlobal("plr.completed", "completed")}, {withUnit(remainingTotal)} {s.tGlobal("plr.remaining", "remaining")})
                  </span>
                </p>
              </section>
            )}

            {/* 1 · Truck */}
            {/* inactive step stays mounted (hidden) so nothing typed is lost when moving between steps */}
            <section className={cn(cardCls, !showStep1 && "hidden")} data-testid="lent-step1">
              <SectionTitle n="1" tone="blue" title={stepped ? s.t("sec_truck_road", "By Road (Truck / Trailer)") : s.t("sec_truck_title", "Truck")} optional={purchaseLoading ? s.t("optional_tag", "optional") : undefined} />
              {purchaseLoading && (
                <p data-testid="lent-truck-optional-note" className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {s.t("truck_optional_note", "Add a truck only if the goods are loaded on one — leave it empty otherwise.")}
                </p>
              )}
              {purchaseLoading && truckMode === "permanent" && !values.truckId && (
                <RegisteredTruckSearch
                  label={s.t("pick_registered_truck", "Search Truck Registration")}
                  placeholder={s.t("ph_registered_truck", "Truck number, driver, company…")}
                  emptyText={s.t("no_registered_truck", "No registered truck found.")}
                  kindLabel={(k) => (k === "temporary" ? s.t("truck_kind_temporary", "Temporary") : s.t("truck_kind_permanent", "Permanent"))}
                  onPick={pickRegisteredTruck}
                />
              )}
              {purchaseLoading && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px]" data-testid="lent-truck-actions">
                  {values.truckId && (
                    <button type="button" data-testid="lent-truck-change" onClick={() => { setTruckModeState("permanent"); setValues((v) => ({ ...v, truckId: undefined, truckNo: "", truckName: "", driverName: "", driverMobile: "" })); }}
                      className="rounded-md border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">{s.t("truck_change", "Change truck")}</button>
                  )}
                  {!values.truckId && truckMode === "permanent" && (<>
                    <a href="/dashboard/clearing-agent/truck-registration" target="_blank" rel="noreferrer" data-testid="lent-truck-register-new"
                      className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">{s.t("truck_register_new", "Register new truck")}</a>
                    <button type="button" data-testid="lent-truck-temp-entry" onClick={() => setTruckMode("temporary")}
                      className="rounded-md border border-amber-300 px-2 py-1 font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-200">{s.t("truck_use_temporary", "Not in master? Enter as temporary truck")}</button>
                  </>)}
                  {!values.truckId && truckMode === "temporary" && (
                    <button type="button" data-testid="lent-truck-search-master" onClick={() => setTruckMode("permanent")}
                      className="rounded-md border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">{s.t("truck_search_master", "Search the Truck Master instead")}</button>
                  )}
                </div>
              )}
              {(!purchaseLoading || values.truckId || truckMode === "temporary") && (<>
              {!purchaseLoading && trucks.length > 0 && (
                <Field htmlFor={id("pick")} label={s.t("pick_truck", "Registered truck")} className="mb-3">
                  <select id={id("pick")} data-testid="lent-pick-truck" className={selectCls} value={values.truckId ?? ""} onChange={(e) => pickTruck(e.target.value)}>
                    <option value="">{purchaseLoading ? s.t("pick_truck_choose", "Select a truck from the Truck Master") : s.t("pick_truck_manual", "Enter manually")}</option>
                    {trucks.map((t) => <option key={t.id} value={t.id}>{t.truck_number}{t.truck_name ? ` · ${t.truck_name}` : ""}</option>)}
                  </select>
                </Field>
              )}
              {purchaseLoading && (values.truckId || truckMode === "temporary") && (
                <p data-testid="lent-truck-kind-note" className={cn("mb-3 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold",
                  values.truckId ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200")}>
                  {values.truckId
                    ? `${s.t("truck_badge_registered", "Registered truck")} — ${s.t("truck_registered_note", "from the Truck Master.")}`
                    : `${s.t("truck_badge_temp", "Temporary truck")} — ${s.t("truck_temp_note", "not in the Truck Master yet. Confirm it later in Truck Registration.")}`}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field htmlFor={id("truckNo")} label={s.t("f_truck_no", "Truck number")} required={!purchaseLoading} error={errorOf("truckNo")} errorId="lent-err-truckNo">
                  <Input id={id("truckNo")} ref={truckRef} data-testid="lent-truck-no" dir="ltr" className={fieldCls} aria-invalid={invalid("truckNo")}
                    placeholder={s.t("ph_truck_no", "e.g. DXB 12345")} value={values.truckNo}
                    readOnly={purchaseLoading && truckMode === "permanent" && Boolean(values.truckId)}
                    onChange={(e) => setValues((v) => ({ ...v, truckNo: e.target.value, truckId: undefined }))} />
                </Field>
                <Field htmlFor={id("truckName")} label={s.t("f_truck_name", "Truck name")}>
                  <Input id={id("truckName")} data-testid="lent-truck-name" list={id("truckNames")} className={fieldCls} placeholder={s.t("ph_truck_name", "e.g. Truck D")}
                    value={values.truckName} onChange={(e) => set("truckName", e.target.value)} />
                  <datalist id={id("truckNames")}>{truckNames.map((x) => <option key={x.code} value={x.name || x.code} />)}</datalist>
                </Field>
                <Field htmlFor={id("driverName")} label={s.t("f_driver_name", "Driver name")}>
                  <Input id={id("driverName")} data-testid="lent-driver-name" className={fieldCls}
                    value={values.driverName} onChange={(e) => set("driverName", e.target.value)} />
                </Field>
                <Field htmlFor={id("driverMobile")} label={s.t("f_driver_mobile", "Driver mobile")} error={errorOf("driverMobile")} errorId="lent-err-driverMobile">
                  <Input id={id("driverMobile")} data-testid="lent-driver-mobile" dir="ltr" inputMode="tel" className={fieldCls} aria-invalid={invalid("driverMobile")}
                    value={values.driverMobile} onChange={(e) => set("driverMobile", e.target.value)} />
                </Field>
              </div>
              </>)}
            </section>

            {/* 2 · Load */}
            <div className={cn("space-y-3", !showStep2 && "hidden")} data-testid="lent-step2">
            <section className={cardCls}>
              <SectionTitle n="2" tone="amber" title={s.t("sec_load_title", "Load")} />
              <div className="grid gap-3 sm:grid-cols-2">
                {goodsOptions && goodsOptions.length > 0 && (
                  <Field htmlFor={id("goods")} label={s.t("f_goods", "Goods")} className="sm:col-span-2">
                    <select id={id("goods")} data-testid="lent-goods" className={selectCls} value={values.goodsKey ?? ""}
                      onChange={(e) => { setQtyDirty(false); set("goodsKey", e.target.value); }}>
                      {goodsOptions.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                    </select>
                  </Field>
                )}
                <Field htmlFor={id("date")} label={s.t("f_loading_date", "Loading date")} required error={errorOf("loadingDate")} errorId="lent-err-loadingDate">
                  <Input id={id("date")} data-testid="lent-date" type="date" className={fieldCls} aria-invalid={invalid("loadingDate")}
                    value={values.loadingDate} onChange={(e) => set("loadingDate", e.target.value)} />
                </Field>
                <Field htmlFor={id("qty")} required error={errorOf("quantity", qtyDirty)} errorId="lent-err-quantity"
                  label={s.t("f_quantity", "Quantity")} hint={`(${s.t("f_max", "max")} ${fmt(maxQty)})`}>
                  <Input id={id("qty")} data-testid="lent-qty" type="number" step="any" min="0" inputMode="decimal" dir="ltr" className={fieldCls}
                    aria-invalid={invalid("quantity", qtyDirty)} value={values.quantity} onChange={(e) => onQuantity(e.target.value)} />
                </Field>
                {unit && (
                  <Field htmlFor={id("qtyName")} label={s.t("f_quantity_name", "Quantity name")} hint={`(${s.t("quantity_name_hint", "from the bill / Quantity Name master")})`}>
                    <select id={id("qtyName")} data-testid="lent-qty-name" className={selectCls} value={unit} disabled onChange={() => undefined}>
                      {quantityNames.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </Field>
                )}
                <Field htmlFor={id("gross")} label={s.t("f_gross", "Gross weight (kg)")} error={errorOf("grossWeight")} errorId="lent-err-grossWeight">
                  <Input id={id("gross")} data-testid="lent-gross" type="number" step="any" min="0" inputMode="decimal" dir="ltr" className={fieldCls}
                    aria-invalid={invalid("grossWeight")} value={values.grossWeight} onChange={(e) => set("grossWeight", e.target.value)} />
                </Field>
                <Field htmlFor={id("net")} label={s.t("f_net", "Net weight (kg)")} error={errorOf("netWeight")} errorId="lent-err-netWeight">
                  <Input id={id("net")} data-testid="lent-net" type="number" step="any" min="0" inputMode="decimal" dir="ltr" className={fieldCls}
                    aria-invalid={invalid("netWeight")} value={values.netWeight} onChange={(e) => set("netWeight", e.target.value)} />
                </Field>
              </div>
            </section>

            {/* 3 · Where will it go? */}
            <section className={cardCls}>
              <SectionTitle n="3" tone="emerald" title={s.t("sec_dest_title", "Where will it go?")} />
              <div className="grid grid-cols-3 gap-2">
                {DEST_CARDS.map(({ kind, Icon, title: [tk, tf], sub: [sk, sf], testId }) => {
                  const active = values.destinationKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      data-testid={testId}
                      aria-pressed={active}
                      onClick={() => set("destinationKind", kind)}
                      className={cn(
                        "flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 text-center transition-colors",
                        active ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500 dark:bg-blue-950/40" : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800",
                      )}
                    >
                      <Icon aria-hidden="true" className={cn("h-5 w-5", active ? "text-blue-600" : "text-slate-500")} />
                      <span className="text-xs font-bold">{s.t(tk, tf)}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {purchaseLoading && kind === "warehouse" ? s.t("dest_warehouse_sub_account", "Transfer to warehouse account") : purchaseLoading && kind === "export" ? s.t("dest_export_sub_optional", "Details optional") : s.t(sk, sf)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {values.destinationKind === "warehouse" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="lent-dest-warehouse-fields">
                  <Field htmlFor={id("wh")} label={purchaseLoading ? s.t("wh_transfer_to", "Transfer to warehouse (account)") : s.t("wh_name", "Warehouse name")} required
                    className={purchaseLoading ? "sm:col-span-2" : undefined}
                    error={values.warehouseOther ? undefined : errorOf("warehouse.name")} errorId="lent-err-warehouse-name">
                    {warehouses.length > 6 && (
                      <Input data-testid="lent-wh-search" dir="auto" className={cn(fieldCls, "mb-1.5")} placeholder={s.t("wh_search", "Search warehouse by name, code or area…")}
                        value={whQuery} onChange={(e) => setWhQuery(e.target.value)} aria-label={s.t("wh_search", "Search warehouse by name, code or area…")} />
                    )}
                    <select id={id("wh")} data-testid="lent-wh-select" className={selectCls} value={whSelectValue}
                      aria-invalid={values.warehouseOther ? undefined : invalid("warehouse.name")} onChange={(e) => pickWarehouse(e.target.value)}>
                      <option value="">{s.t("wh_pick", "Select warehouse")}</option>
                      {shownWarehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouse_code ? `${w.warehouse_code} · ` : ""}{w.warehouse_name}{(w.area_name || w.city_name) ? ` · ${w.area_name || w.city_name}` : ""}</option>)}
                      <option value={OTHER}>{s.t("wh_other", "Other")}</option>
                    </select>
                  </Field>
                  {purchaseLoading ? (
                    pickedWarehouse && (
                      <div data-testid="lent-wh-account" className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] dark:border-emerald-900 dark:bg-emerald-950/40 sm:col-span-2">
                        <span className="text-slate-500">{s.t("wh_account_no", "Warehouse account no.")}</span>
                        <bdi className="text-end font-mono font-bold">{pickedWarehouse.warehouse_code || "—"}</bdi>
                        <span className="text-slate-500">{s.t("wh_name", "Warehouse name")}</span>
                        <span className="text-end font-bold">{pickedWarehouse.warehouse_name}</span>
                        {(pickedWarehouse.area_name || pickedWarehouse.city_name || pickedWarehouse.country_name) && (<>
                          <span className="text-slate-500">{s.t("wh_location", "Location")}</span>
                          <span className="text-end font-semibold">{[pickedWarehouse.area_name, pickedWarehouse.city_name, pickedWarehouse.country_name].filter(Boolean).join(", ")}</span>
                        </>)}
                      </div>
                    )
                  ) : null}
                  {(!purchaseLoading || values.warehouseOther) && (
                  <Field htmlFor={id("whMobile")} label={s.t("wh_mobile", "Warehouse mobile")} required={!purchaseLoading} error={errorOf("warehouse.mobile")} errorId="lent-err-warehouse-mobile">
                    <Input id={id("whMobile")} data-testid="lent-wh-mobile" dir="ltr" inputMode="tel" className={fieldCls} aria-invalid={invalid("warehouse.mobile")}
                      placeholder={s.t("ph_mobile", "+ country code and number")} value={values.warehouseMobile} onChange={(e) => set("warehouseMobile", e.target.value)} />
                  </Field>
                  )}
                  {values.warehouseOther && (
                    <Field htmlFor={id("whOther")} label={s.t("wh_name", "Warehouse name")} required className="sm:col-span-2"
                      error={errorOf("warehouse.name")} errorId="lent-err-warehouse-name">
                      <Input id={id("whOther")} data-testid="lent-wh-other-name" className={fieldCls} aria-invalid={invalid("warehouse.name")}
                        value={values.warehouseName} onChange={(e) => set("warehouseName", e.target.value)} />
                    </Field>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:col-span-2">
                    {s.t("wh_hint", "The goods go to this warehouse. Stock status becomes In warehouse after receiving.")}
                  </p>
                </div>
              )}

              {values.destinationKind === "shift" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="lent-dest-shift-fields">
                  <Field htmlFor={id("shTruck")} label={s.t("sh_truck_no", "New truck number")} required error={errorOf("shift.toTruckNo")} errorId="lent-err-shift-toTruckNo">
                    <Input id={id("shTruck")} data-testid="lent-shift-truck-no" dir="ltr" className={fieldCls} aria-invalid={invalid("shift.toTruckNo")}
                      placeholder={s.t("ph_truck_no", "e.g. DXB 12345")} value={values.shiftToTruckNo} onChange={(e) => set("shiftToTruckNo", e.target.value)} />
                  </Field>
                  <Field htmlFor={id("shName")} label={s.t("sh_truck_name", "New truck name")}>
                    <Input id={id("shName")} data-testid="lent-shift-truck-name" list={id("truckNames")} className={fieldCls} placeholder={s.t("ph_truck_name", "e.g. Truck D")}
                      value={values.shiftToTruckName} onChange={(e) => set("shiftToTruckName", e.target.value)} />
                  </Field>
                  <Field htmlFor={id("shMobile")} label={s.t("sh_mobile", "New driver mobile")} required error={errorOf("shift.toDriverMobile")} errorId="lent-err-shift-toDriverMobile">
                    <Input id={id("shMobile")} data-testid="lent-shift-mobile" dir="ltr" inputMode="tel" className={fieldCls} aria-invalid={invalid("shift.toDriverMobile")}
                      placeholder={s.t("ph_mobile", "+ country code and number")} value={values.shiftToDriverMobile} onChange={(e) => set("shiftToDriverMobile", e.target.value)} />
                  </Field>
                  <Field htmlFor={id("shDate")} label={s.t("sh_date", "Shift date")} error={errorOf("shift.date")} errorId="lent-err-shift-date">
                    <Input id={id("shDate")} data-testid="lent-shift-date" type="date" className={fieldCls} aria-invalid={invalid("shift.date")}
                      value={values.shiftDate} onChange={(e) => set("shiftDate", e.target.value)} />
                  </Field>
                  <p className="text-[11px] font-medium text-red-600 sm:col-span-2">
                    {s.t("sh_hint", "After saving, the first truck shows EMPTY in red and the new truck shows the goods on board.")}
                  </p>
                </div>
              )}

              {values.destinationKind === "export" && (
                <div className="mt-3 space-y-3" data-testid="lent-dest-export-fields">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {EXPORT_MODES.map((mode) => {
                      const ModeIcon = MODE_ICON[mode];
                      const active = values.exportMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          data-testid={`lent-export-mode-${mode}`}
                          aria-pressed={active}
                          onClick={() => set("exportMode", mode)}
                          className={cn(
                            "flex items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                            active ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
                          )}
                        >
                          <ModeIcon aria-hidden="true" className="h-3.5 w-3.5" />
                          {s.t(...MODE_LABEL[mode])}
                        </button>
                      );
                    })}
                  </div>
                  {props.exportDetailsOptional && (
                    <p data-testid="lent-export-optional-note" className="rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                      {s.t("export_optional_note", "Optional — fill in only what you know now. The goods wait in the export list and these details are completed when the Sale is made.")}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {exportSpecs.map((spec) => (
                      <Field key={`${values.exportMode}-${spec.key}`} htmlFor={id(`exp-${spec.key}`)} label={s.tGlobal(spec.labelKey, spec.labelKey)} required={spec.required && !props.exportDetailsOptional}
                        error={errorOf(`export.${spec.key}`)} errorId={`lent-err-export-${spec.key}`}>
                        <Input id={id(`exp-${spec.key}`)} data-testid={`lent-exp-${spec.key}`} className={fieldCls} aria-invalid={invalid(`export.${spec.key}`)}
                          dir={spec.kind === "mobile" ? "ltr" : undefined} inputMode={spec.kind === "mobile" ? "tel" : undefined}
                          value={values.exportFields[spec.key] ?? ""} onChange={(e) => setExportField(spec.key, e.target.value)} />
                      </Field>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Remarks */}
            <section className={cardCls}>
              <SectionTitle tone="slate" title={s.tGlobal("common.remarks", "Remarks")} />
              <Input data-testid="lent-remarks" aria-label={s.tGlobal("common.remarks", "Remarks")} className={fieldCls} placeholder={s.t("ph_optional", "Optional")}
                value={values.remarks} onChange={(e) => set("remarks", e.target.value)} />
            </section>
            </div>
          </form>

          {/* Trucks now + entries of this bill */}
          <div className="space-y-4 border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:h-full lg:overflow-y-auto lg:border-s lg:border-t-0">
            <section data-testid="lent-trucks-now">
              <h3 className={captionCls}>{s.t("trucks_now", "Trucks now")}</h3>
              {board.length === 0 ? (
                <p className="text-xs text-slate-500">{s.t("no_trucks", "No trucks yet.")}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {board.map((c) => (
                    <div
                      key={c.truckNo}
                      data-testid="lent-truck-card"
                      data-truck-no={c.truckNo}
                      data-empty={c.empty ? "true" : "false"}
                      className={cn("rounded-lg border px-2.5 py-1.5", c.empty ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40")}
                    >
                      <p className="flex items-baseline gap-1.5">
                        <span className="font-mono text-[11px] font-bold">{c.truckNo}</span>
                        {c.truckName ? <span className="text-[10px] text-slate-500">{c.truckName}</span> : null}
                        <TruckKindBadge registered={Boolean(c.registered)} s={s} />
                      </p>
                      {c.empty
                        ? <p className="text-xs font-bold text-red-600">{s.t("empty_moved", "EMPTY — goods moved on")}</p>
                        : <p className="text-xs text-slate-700 dark:text-slate-200"><b>{withUnit(c.onBoard)}</b> {s.t("on_board", "on board")}</p>}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section data-testid="lent-entries">
              <h3 className={captionCls}>{s.t("entries", "Entries")} ({newestFirst.length})</h3>
              {newestFirst.length === 0 ? (
                <p className="text-xs text-slate-500">{s.t("no_entries", "No loading entries yet.")}</p>
              ) : (
                <ul className="space-y-2">
                  {newestFirst.map((e) => {
                    const d = e.destination ?? null;
                    const fromNo = normalizeTruckNo(e.truckNo);
                    const toNo = shiftTargetOf(d, fromNo);
                    const shifted = !!toNo;
                    const stock = stockStatusOf(e, {
                      received: /^(received|in_warehouse)$/i.test(e.status ?? ""),
                      departed: /^(departed|in_transit)$/i.test(e.status ?? ""),
                    });
                    const facts = [
                      e.gross != null ? `${s.t("gross", "Gross")} ${fmt(e.gross)}` : null,
                      e.net != null ? `${s.t("net", "Net")} ${fmt(e.net)} ${s.t("kg", "kg")}` : null,
                      e.driverName ? `${s.t("driver", "Driver")} ${e.driverName}` : null,
                    ].filter(Boolean).join(" · ");
                    return (
                      <li
                        key={e.id}
                        data-testid="lent-entry"
                        data-shifted={shifted ? "true" : "false"}
                        className={cn("space-y-1 rounded-xl border p-2.5", shifted ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60")}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="flex flex-wrap items-baseline gap-x-1.5 text-[11px]">
                            <span className="font-mono font-bold">{fromNo && fromNo !== "—" && fromNo !== "-" ? fromNo : s.t("no_truck", "No truck")}</span>
                            {e.truckName ? <span className="text-slate-500">{e.truckName}</span> : null}
                            {truckKindOf(e) !== "none" && <TruckKindBadge registered={truckKindOf(e) === "registered"} s={s} />}
                            <span className="text-slate-400">· {e.loadingDate}</span>
                          </p>
                          <p className="shrink-0 text-sm font-bold">{withUnit(e.quantity)}</p>
                        </div>
                        {facts ? <p className="text-[10px] text-slate-500 dark:text-slate-400">{facts}</p> : null}
                        {renderDestinationLine(e)}
                        {shifted && (
                          <p className="flex items-center gap-1.5 text-[11px] font-bold text-red-600">
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-600" />
                            {s.t("truck_now_empty", "{from} is now empty (goods moved to {to})").replace("{from}", fromNo).replace("{to}", toNo)}
                          </p>
                        )}
                        <p className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {s.t("st_recorded", "Recorded")}
                          </span>
                          {stock !== "loaded" && (
                            <span data-testid="lent-stock-status" data-status={stock} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                              {s.t(...STATUS_LABEL[stock])}
                            </span>
                          )}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>

        {shownError && (
          <div role="alert" data-testid="lent-error" className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {shownError}
          </div>
        )}

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="min-w-0 flex-1 text-[11px] text-slate-500 dark:text-slate-400">
            {props.showPaymentNote === false ? null : s.t("payment_note", "Payment is separate from loading and never blocks it.")}
          </p>
          <div className="flex items-center gap-2">
            {stepped && step === 2 && (
              <button
                type="button"
                data-testid="lent-step-back"
                onClick={() => setStep(1)}
                className="h-9 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              >
                <span className="rtl:rotate-180 inline-block" aria-hidden="true">←</span> {s.tGlobal("plr.back", "Back")}
              </button>
            )}
            <button
              type="button"
              data-testid="lent-cancel"
              onClick={onClose}
              className="h-9 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
            >
              {s.tGlobal("common.cancel", "Cancel")}
            </button>
            {stepped && step === 1 && (
              <button
                type="button"
                data-testid="lent-step-next"
                onClick={() => setStep(2)}
                className="inline-flex h-9 items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                {s.tGlobal("plr.next", "Next")} <span className="ms-1.5 inline-block rtl:rotate-180" aria-hidden="true">→</span>
              </button>
            )}
            <button
              type="button"
              data-testid="lent-submit"
              disabled={saving}
              onClick={() => void submit()}
              className={cn("inline-flex h-9 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60", stepped && step === 1 && "hidden")}
            >
              <Check aria-hidden="true" className="me-1.5 h-4 w-4" />
              {saving ? s.tGlobal("common.saving", "Saving...") : s.t("confirm", "Confirm & record loading")}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}
