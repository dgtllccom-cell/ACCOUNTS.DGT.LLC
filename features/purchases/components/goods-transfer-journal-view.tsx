"use client";

/**
 * Local Purchase — Transfer & Verification (Goods Transfer Journal)
 *
 * Shows the posted voucher, its 4-step journey (Purchase → Loading → Warehouse / Export → Stock) and every saved transfer.
 * The steps come from buildTransferFlow; "Other destinations" keeps the lot-level Inter-Country / Third-Party routing.
 * It never posts or repeats the purchase's financial entries; every quantity stays tied to one permanent Lot.
 * Five-language / RTL via useErpScreen("gtj") — page strings use "lptv"; all strings live in lib/i18n/ui.ts.
 */

import { CurrencyName } from "@/components/i18n/currency-name";
import Link from "next/link";
import { localPurchaseBillNo } from "@/lib/purchases/local-purchase-number";
import { LoadingEntryPanel } from "@/components/erp/loading-entry-panel";
import {
  destinationReference,
  parseDestination,
  stockStatusOf,
  storedEntryFields,
  type LoadingEntryValues,
  type PanelEntry,
} from "@/lib/loading/entry-model";
import { localPurchaseLoadingStats } from "@/lib/purchases/local-purchase-loading-entry";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Building2, Warehouse, Store, Ship, Globe2, PauseCircle, X, Loader2, CheckCircle2, Package, AlertTriangle, Truck, User, Pencil, Plus, Clock } from "lucide-react";
import { stageForShippingMode } from "@/lib/purchases/local-purchase-destination";
import { EXPORT_PLACE_PREFIX, buildTransferFlow, type FlowEvent } from "@/lib/purchases/local-purchase-transfer-flow";
import { openScopedGenericReport } from "@/lib/reports/open-scoped-report";
import { KV, LocalPurchaseTransferPanel, dateFmt, qtyFmt, wtFmt } from "./local-purchase-transfer-panel";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import {
  WarehouseHistoryDialog,
  WarehouseHistoryMenu,
  WarehouseTransferPanel,
  warehouseTransferIntentLabel,
  type WarehouseHistoryAction,
  type WarehouseEntrySource,
} from "./warehouse-transfer-workflow";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { LocationHierarchySelect } from "@/features/locations/components/location-hierarchy-select";

type Json = any;

const fmt = (n: unknown, d = 2) =>
  Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

async function api(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<{ ok: boolean; data: Json; error: string; code?: string }> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.ok === false) {
      return { ok: false, data: null, error: json?.error?.message || json?.error || `HTTP ${res.status}`, code: json?.error?.code || json?.code || undefined };
    }
    return { ok: true, data: json.data ?? json, error: "" };
  } catch (e: any) {
    return { ok: false, data: null, error: e?.message || "Network error" };
  }
}

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k${Date.now()}${Math.random().toString(36).slice(2)}`;

type S = ReturnType<typeof useErpScreen>;

const PURPOSES = [
  { id: "own_warehouse", icon: Warehouse },
  { id: "dgt_warehouse", icon: Building2 },
  { id: "third_party_warehouse", icon: Package },
  { id: "local_sale", icon: Store },
  { id: "export_customer", icon: Ship },
  { id: "export_dgt_branch", icon: Globe2 },
  { id: "hold", icon: PauseCircle },
] as const;
type PurposeId = (typeof PURPOSES)[number]["id"];

const PURPOSE_DEFAULTS: Record<PurposeId, string> = {
  export_customer: "A. Export Shipment (Customer)",
  export_dgt_branch: "A. Export Shipment (DGT Country Branch)",
  own_warehouse: "B. Warehouse (Own Facility)",
  third_party_warehouse: "B. Warehouse (Third-Party Facility)",
  dgt_warehouse: "C. Branch Transfer (Another DGT Branch)",
  hold: "D. Confirm & Hold (Current Location)",
  local_sale: "Local Market Sale",
};

function FullScreen({
  s,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  s: S;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const node = (
    <div
      role="dialog"
      aria-modal="true"
      dir={s.dir}
      className="fixed inset-0 z-[70] flex flex-col bg-slate-50 dark:bg-slate-950"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-black text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle ? <p className="truncate text-[11px] text-slate-500">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={s.t("close", "Close")}
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-3xl space-y-4">{children}</div>
      </div>
      {footer ? (
        <div className="border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-3xl items-center justify-end gap-2">{footer}</div>
        </div>
      ) : null}
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}

function Field({
  s,
  label,
  children,
  hint,
}: {
  s: S;
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className={`mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 ${s.textStart}`}>
        {label}
      </span>
      {children}
      {hint ? <span className={`mt-1 block text-[11px] text-slate-400 ${s.textStart}`}>{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900";

function Picker({
  s,
  label,
  kind,
  countryId,
  value,
  onChange,
  hint,
}: {
  s: S;
  label: string;
  kind: "ledger" | "account";
  countryId: string;
  value: { id: string; text: string } | null;
  onChange: (v: { id: string; text: string } | null) => void;
  hint?: string;
}) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !countryId) return;
    const h = setTimeout(async () => {
      const r = await api(
        "GET",
        `/api/erp/goods-transfers/ledger-options?countryId=${countryId}&q=${encodeURIComponent(q)}${
          kind === "account" ? "&kind=account" : ""
        }`
      );
      if (r.ok) setRows(kind === "account" ? r.data.accounts : r.data.ledgers);
    }, 250);
    return () => clearTimeout(h);
  }, [q, open, countryId, kind]);
  return (
    <Field s={s} label={label} hint={hint}>
      <div className="relative">
        <input
          className={inputCls}
          value={open ? q : value?.text ?? ""}
          placeholder={s.t("search_ph", "Search by code or name…")}
          onFocus={() => {
            setOpen(true);
            setQ("");
          }}
          onChange={(e) => setQ(e.target.value)}
        />
        {value && !open ? (
          <button
            type="button"
            aria-label={s.t("clear", "Clear")}
            className="absolute end-2 top-2.5 text-slate-400"
            onClick={() => onChange(null)}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {open ? (
          <div className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
            {rows.length === 0 ? (
              <div className="p-3 text-[11px] text-slate-400">{s.t("no_results", "No matching records.")}</div>
            ) : null}
            {rows.map((r) => (
              <button
                type="button"
                key={r.id}
                className={`block w-full px-3 py-2 text-xs hover:bg-blue-50 dark:hover:bg-slate-800 ${s.textStart}`}
                onClick={() => {
                  onChange({ id: r.id, text: `${r.code ?? ""} — ${r.name ?? ""}`.trim() });
                  setOpen(false);
                }}
              >
                <span className="font-mono text-[11px] text-slate-500">{r.code}</span> {r.name}
              </button>
            ))}
            <button
              type="button"
              className="block w-full border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500"
              onClick={() => setOpen(false)}
            >
              {s.t("close", "Close")}
            </button>
          </div>
        ) : null}
      </div>
    </Field>
  );
}
const CARD = "min-w-0 overflow-hidden rounded-xl border border-[#dfe6f2] bg-white shadow-sm";
const HEAD = {
  blue: "bg-[#f1f6ff] text-[#1d4ed8]",
  green: "bg-[#f0faf4] text-[#15803d]",
  purple: "bg-[#f5f3ff] text-[#5b3fc4]",
  amber: "bg-[#fffaf0] text-[#a16207]",
  teal: "bg-[#effbfc] text-[#0e7490]",
  plain: "bg-white text-[#13204a]",
} as const;
const TOP_BTN = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#cfd8e8] bg-white px-3 text-xs font-bold text-[#1b2540] hover:bg-slate-50";

function Card({ title, tone, children }: { title: string; tone: keyof typeof HEAD; children: React.ReactNode }) {
  return (
    <section className={CARD}>
      <h2 className={`border-b border-[#dfe6f2] px-3.5 py-2.5 text-[13.5px] font-bold ${HEAD[tone]}`}>{title}</h2>
      <div className="px-3.5 py-2.5 text-[12.5px]">{children}</div>
    </section>
  );
}

const money = (v: unknown) => (v == null ? "—" : fmt(v));
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** One row per goods line, exactly as saved on the bill; a bill without saved lines uses its lots. */
function goodsRows(purchase: Json, lots: Json[]) {
  const saved: Json[] = (Array.isArray(purchase.lineItems) ? purchase.lineItems : []).filter((l: Json) => num(l.quantityCount ?? l.numbers ?? l.qty) > 0);
  if (saved.length) {
    return saved.map((l, i) => {
      const lot = lots.find((x) => x.line_key === l.id) ?? (saved.length === lots.length ? lots[i] : null);
      const qty = num(l.quantityCount ?? l.numbers ?? l.qty);
      const gross = num(l.totalGrossWeight ?? l.grossWeight);
      const net = num(l.netWeight) || gross;
      const vat = num(l.taxAmount ?? l.vatAmount);
      const final = num(l.finalCost ?? l.amount);
      const amount = num(l.purchaseCost) || final - vat;
      return {
        name: lot?.goods_name || l.goodsName || "—", hs: l.hsCode || l.chsCode || purchase.hsCode || "—", brand: l.brand || "—", size: l.size || "—",
        qty, unit: lot?.unit_name || l.quantityName || "—", per: num(l.weightPerPkg) || (qty ? gross / qty : 0), gross, net, price: num(l.purchaseRate ?? l.rate), amount, vat, final: final || amount + vat,
      };
    });
  }
  return lots.map((l) => {
    const qty = num(l.qty_purchased);
    const gross = num(l.gross_weight_kg);
    const net = num(l.net_weight_kg) || gross;
    const final = num(l.original_cost);
    const vat = lots.length === 1 ? num(purchase.taxAmount) : 0;
    return {
      name: l.goods_name || "—", hs: purchase.hsCode || "—", brand: l.brand || "—", size: l.size || "—", qty, unit: l.unit_name || "—",
      per: qty ? gross / qty : 0, gross, net, price: lots.length === 1 ? num(purchase.purchaseRate) : net ? final / net : 0, amount: final - vat, vat, final,
    };
  });
}

export function GoodsTransferJournalView({ purchaseId, lang, warehouseEntry }: { purchaseId: string; lang?: string; warehouseEntry?: WarehouseEntrySource }) {
  const s = useErpScreen("gtj", lang);
  const v = useErpScreen("lptv", lang);
  const router = useRouter();
  const [data, setData] = useState<Json>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [picking, setPicking] = useState(false);
  // PR #491: lot-tied warehouse dispatch, partial receipt, wrong-warehouse correction and reversal.
  const [warehouseAction, setWarehouseAction] = useState<WarehouseHistoryAction | null>(null);
  const [form, setForm] = useState<{ purpose: PurposeId; lot: Json; row: Json } | null>(null);
  const [cancelling, setCancelling] = useState<Json>(null);
  const [next, setNext] = useState<"receive" | "load" | null>(null);
  const [loadingPanelOpen, setLoadingPanelOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Json | null>(null);
  const [loadingPanelBusy, setLoadingPanelBusy] = useState(false);
  const historyRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await api("GET", `/api/erp/purchases/local-purchase/${purchaseId}/goods-transfer?lang=${s.lang}`);
    if (r.ok) {
      setData(r.data);
      setError("");
    } else {
      setData(null);
      setError(r.error);
    }
    setLoading(false);
  }, [purchaseId, s.lang]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(() => setToast(null), toast.kind === "err" ? 12000 : 6000);
    return () => clearTimeout(h);
  }, [toast]);

  const flow = useMemo(() => (data?.purchase ? buildTransferFlow(data) : null), [data]);
  const warehouseTransfers: Json[] = useMemo(() => (data?.transfers ?? []).filter((t: Json) =>
    t.purpose === "own_warehouse" || t.purpose === "dgt_warehouse"), [data]);
  const finishWarehouseAction = async (message: string) => {
    setWarehouseAction(null);
    setToast({ kind: "ok", text: message });
    await load();
  };
  const lots: Json[] = useMemo(() => data?.lots ?? [], [data]);
  const lotById = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);
  const rows = useMemo(() => (data?.purchase ? goodsRows(data.purchase, lots) : []), [data, lots]);

  if (!data && (loading || !error)) {
    return (
      <div dir={s.dir} className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading…")}
      </div>
    );
  }
  if (!data || !flow) {
    return (
      <div dir={s.dir} className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <AlertTriangle className="me-2 inline h-4 w-4" />
        {error}
      </div>
    );
  }

  const purchase = data.purchase;
  const trade = data.destinationTrade;
  const cur = purchase.currency || "";
  const voucherNo = localPurchaseBillNo({ ...purchase, id: purchase.id || purchaseId });
  const loadingStats = localPurchaseLoadingStats({
    ...purchase,
    numbers: purchase?.numbers || flow.purchased,
    loading_details: purchase?.loadingDetails,
  });
  const latestEntry = loadingStats.entries.at(-1);
  const latestDest = parseDestination(latestEntry?.destination);
  const latestDestLabel =
    (latestDest ? destinationReference(latestDest) : "") ||
    latestEntry?.transportDetails ||
    latestEntry?.warehouseName ||
    purchase?.warehouseName ||
    "—";

  const describeEntryDestination = (entry: Json) => {
    const destObj = parseDestination(entry?.destination);
    if (!destObj) return String(entry?.transportDetails || entry?.route || "—");
    if (destObj.kind === "warehouse") {
      return [
        s.tGlobal("lent.to_warehouse", "To warehouse"),
        destObj.warehouse?.name,
        destObj.warehouse?.mobile,
      ].filter(Boolean).join(" · ");
    }
    if (destObj.kind === "shift") {
      return [
        s.tGlobal("lent.shifted_to", "Shifted to"),
        destObj.shift?.toTruckNo,
        destObj.shift?.toTruckName ? `(${destObj.shift.toTruckName})` : "",
        destObj.shift?.toDriverMobile,
      ].filter(Boolean).join(" · ");
    }
    const ref = destinationReference(destObj);
    const modeKey = destObj.export?.mode ? `lent.mode_${destObj.export.mode}` : "lent.dest_export";
    return [s.tGlobal(modeKey, destObj.export?.mode || "Export"), ref].filter(Boolean).join(" · ");
  };

  const entryDefaults = (entry: Json | null): Partial<LoadingEntryValues> => {
    if (!entry) {
      return {
        warehouseId: String(purchase?.warehouseId || ""),
        warehouseName: String(purchase?.warehouseName || ""),
      };
    }
    const destObj = parseDestination(entry.destination);
    return {
      truckId: entry.truckId ? String(entry.truckId) : "",
      truckNo: String(entry.truckNo || ""),
      truckName: String(entry.truckName || ""),
      driverName: String(entry.driverName || ""),
      driverMobile: String(entry.driverMobile || entry.driverPhone || ""),
      loadingDate: String(entry.loadingDate || "").slice(0, 10),
      quantity: String(entry.loadedQuantity ?? ""),
      grossWeight: entry.grossWeight != null ? String(entry.grossWeight) : "",
      netWeight: entry.netWeight != null ? String(entry.netWeight) : "",
      remarks: String(entry.remarks || ""),
      ...(destObj?.kind ? { destinationKind: destObj.kind } : {}),
      ...(destObj?.kind === "warehouse"
        ? {
            warehouseId: String(destObj.warehouse?.id || ""),
            warehouseName: String(destObj.warehouse?.name || ""),
            warehouseMobile: String(destObj.warehouse?.mobile || ""),
            warehouseOther: Boolean(destObj.warehouse?.other),
          }
        : {}),
      ...(destObj?.kind === "shift"
        ? {
            shiftToTruckNo: String(destObj.shift?.toTruckNo || ""),
            shiftToTruckName: String(destObj.shift?.toTruckName || ""),
            shiftToDriverMobile: String(destObj.shift?.toDriverMobile || ""),
            shiftDate: String(destObj.shift?.date || ""),
          }
        : {}),
      ...(destObj?.kind === "export"
        ? {
            exportMode: destObj.export?.mode ?? "sea",
            exportFields: { ...(destObj.export?.fields ?? {}) },
          }
        : {}),
    };
  };

  const submitLoadingPanelEntry = async (values: LoadingEntryValues): Promise<{ ok: true } | { ok: false; error: string }> => {
    const numQty = Number(values.quantity);
    if (!numQty || numQty <= 0) {
      return { ok: false, error: s.tGlobal("lent.err_number", "Enter a valid number.") };
    }
    const bookedQty = Number(loadingStats.booked || 0);
    const propGross = bookedQty > 0 ? (numQty / bookedQty) * Number(purchase?.totalGrossWeight || 0) : 0;
    const propNet = bookedQty > 0 ? (numQty / bookedQty) * Number(purchase?.netWeight || 0) : 0;
    setLoadingPanelBusy(true);
    try {
      const res = await api("POST", "/api/erp/purchases/local-purchase/destination-stage", {
        purchaseId,
        stage: "loading",
        loadingEntry: {
          ...(editingEntry?.id ? { entryId: String(editingEntry.id) } : {}),
          loadingDate: values.loadingDate,
          truckNo: values.truckNo,
          driverName: values.driverName,
          loadedQuantity: numQty,
          grossWeight: values.grossWeight ? Number(values.grossWeight) : propGross,
          netWeight: values.netWeight ? Number(values.netWeight) : propNet,
          remarks: values.remarks,
          ...storedEntryFields(values),
        },
      });
      if (!res.ok) {
        return { ok: false, error: res.error || s.tGlobal("lent.err_generic", "The loading could not be recorded. Please try again.") };
      }
      setLoadingPanelOpen(false);
      setEditingEntry(null);
      setToast({ kind: "ok", text: s.t("done_transfer_ok", "Local Purchase transfer confirmed and recorded.") });
      await load();
      return { ok: true };
    } finally {
      setLoadingPanelBusy(false);
    }
  };

  const listHref = "/dashboard/purchase/local-purchase";
  const sum = (k: "qty" | "gross" | "net" | "amount" | "vat" | "final") => rows.reduce((a, r) => a + r[k], 0);
  const finalCost = num(purchase.finalCost) || sum("final");
  const charges = (Array.isArray(purchase.extraCharges) ? purchase.extraCharges : []).reduce((a: number, c: Json) => a + num(c?.amount), 0);
  const vatTotal = sum("vat") || num(purchase.taxAmount);
  const subTotal = sum("amount");
  const roundOff = finalCost - subTotal - vatTotal - charges;
  const paid = num(data.verifiedPaid);
  const remaining = Math.max(0, finalCost - paid);
  const ld = purchase.loadingDetails && typeof purchase.loadingDetails === "object" ? purchase.loadingDetails : {};

  const supplier = purchase.supplier || purchase.salesAccountName || "";
  // "Hold" only records a decision: the goods did not move, so it never counts as a transfer.
  const isHold = (e: FlowEvent) => e.kind === "other" && e.purpose === "hold";
  const live = flow.events.filter((e) => e.status !== "cancelled" && e.status !== "returned" && !isHold(e));
  const last = live[live.length - 1] ?? null;
  const lastOf = (...k: FlowEvent["kind"][]) => [...live].reverse().find((e) => k.includes(e.kind)) ?? null;
  const lastLoading = lastOf("loading");
  const lastPlace = lastOf("warehouse", "stock", "export");
  const lastStock = lastOf("warehouse", "stock");

  const placeLabel = (row: Json) =>
    row.warehouse_name ? `${row.warehouse_code ?? ""} ${row.warehouse_name}`.trim() : row.location_label || s.t("purchase_location", "Purchase location");
  const purposeLabel = (p: string) => s.t(`purpose_${p}`, PURPOSE_DEFAULTS[p as PurposeId] ?? p);
  const eventFrom = (e: FlowEvent) =>
    e.kind === "loading" || e.direct ? v.t("place_purchase", "Local Purchase") : e.kind === "other" ? e.fromName || s.t("purchase_location", "Purchase location") : v.t("place_loading", "Loading (In Transit)");
  const eventTo = (e: FlowEvent) =>
    e.kind === "loading" ? [v.t("t_loading", "Loading"), e.toName].filter(Boolean).join(" — ")
      : e.kind === "shortage" ? v.t("place_short", "Shortage / Damage")
      : e.kind === "export" ? e.toName.replace(EXPORT_PLACE_PREFIX, `${v.t("t_export", "Export")}: `)
      : e.toName || purposeLabel(e.purpose ?? "hold");
  const eventStatus = (e: FlowEvent): [string, string] => {
    if (e.status === "cancelled" || e.status === "returned") return [v.t("st_reversed", "Reversed"), "bg-slate-100 text-slate-600"];
    if (e.kind === "shortage") return [v.t("place_short", "Shortage / Damage"), "bg-red-50 text-red-700"];
    if (e.kind === "loading") return [v.t("st_transferred", "Transferred"), "bg-[#e3f4ea] text-[#15803d]"];
    if (e.kind === "export") return [v.t("st_exported", "Sent for export"), "bg-[#eaf1ff] text-[#1d4ed8]"];
    if (e.kind !== "other") return [v.t("st_received", "Received"), "bg-[#e3f4ea] text-[#15803d]"];
    if (isHold(e)) return [v.t("st_hold", "Goods not moved"), "bg-slate-100 text-slate-600"];
    return [s.t(`status_${e.status}`, e.status), e.status === "in_transit" ? "bg-[#fff7e6] text-[#a16207]" : "bg-[#e3f4ea] text-[#15803d]"];
  };

  // One confirmation is one history line. Stock shows as the last step above, not as a second transfer.
  const history = flow.events.map((e) => {
    const [status, tone] = eventStatus(e);
    return { key: e.id, e, no: e.no, from: eventFrom(e), to: eventTo(e), status, tone };
  });

  // A fully transferred bill offers no second transfer here, and does not list its confirmation again.
  // Moving stock onward starts from the Warehouse Register, which opens this page for one lot (warehouseEntry).
  const transferClosed = flow.stage === "complete" && !warehouseEntry;
  const listedTransfers = transferClosed ? warehouseTransfers.filter((t: Json) => !t.transport?.flow) : warehouseTransfers;

  const STATUS = flow.stage === "complete"
    ? { text: v.t("status_complete", "Completed"), tone: "border-[#bfe5cf] bg-[#e3f4ea] text-[#15803d]" }
    : flow.stage === "loaded"
    ? { text: v.t("lock_loading", "Transferred to Loading"), tone: "border-[#bfe5cf] bg-[#e3f4ea] text-[#15803d]" }
    : last
    ? { text: v.t("status_partial", "Partly transferred"), tone: "border-[#c7d8fb] bg-[#eaf1ff] text-[#1d4ed8]" }
    : { text: v.t("status_ready", "Ready to transfer"), tone: "border-[#f3e2bd] bg-[#fff7e6] text-[#a16207]" };

  const reportCols = [
    { key: "no", label: v.t("f_no", "Transfer No.") },
    { key: "date", label: v.t("f_date", "Transfer Date") },
    { key: "from", label: v.t("c_from", "From") },
    { key: "to", label: v.t("c_to", "To") },
    { key: "qty", label: v.t("c_qty", "Qty"), align: "right" as const },
    { key: "gross", label: v.t("c_gross", "Gross Wt"), align: "right" as const },
    { key: "net", label: v.t("c_net", "Net Wt"), align: "right" as const },
    { key: "status", label: v.t("c_status", "Status") },
    { key: "note", label: v.t("c_note", "Note") },
    { key: "by", label: v.t("c_by", "By (User)") },
  ];
  const toReport = (h: (typeof history)[number]) => ({
    no: h.no, date: dateFmt(h.e.date), from: h.from, to: h.to, qty: qtyFmt(h.e.qty), gross: wtFmt(h.e.gross), net: wtFmt(h.e.net), status: h.status, note: h.e.note || "—", by: h.e.by || "—",
  });
  const reportSub = `${voucherNo} — ${supplier}`;
  const print = (e?: FlowEvent) =>
    void openScopedGenericReport({
      title: e ? v.t("slip_title", "Transfer Slip") : v.t("report_title", "Transfer Report"),
      subtitle: reportSub,
      lang: s.lang,
      orientation: "landscape",
      columns: reportCols,
      rows: history.filter((h) => !e || h.e.id === e.id).map(toReport),
      summary: {
        [v.t("h_voucher", "Voucher No.")]: voucherNo,
        [v.t("c_goods", "Goods Name")]: rows.map((r) => r.name).join(", "),
        [v.t("c_qty", "Qty")]: qtyFmt(flow.purchased),
        [v.t("h_status", "Transfer Status")]: STATUS.text,
      },
      countryId: purchase.countryId, countryBranchId: purchase.countryBranchId, cityBranchId: purchase.cityBranchId,
      countryName: purchase.countryName, branchName: purchase.branchName, currency: cur,
    });

  const openNext = () => {
    setNext("receive");
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const viewHistory = () => historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const steps: { t: string; m: string; e: { date: unknown; by?: string; no?: string } | null; state: "done" | "cur" | "todo" | "skip" }[] = [
    { t: v.t("place_purchase", "Local Purchase"), m: v.t("s1", "Voucher posted"), e: data.notPosted ? null : { date: purchase.postedAt, by: purchase.postedByName }, state: data.notPosted ? "cur" : "done" },
    {
      t: v.t("t_loading", "Loading"), m: v.t("s2", "Goods loaded on truck"), e: lastLoading,
      state: data.notPosted ? "todo" : flow.direct && !flow.loaded ? "skip" : flow.loaded > 0 && flow.toLoad <= 0 ? "done" : "cur",
    },
    {
      t: v.t("s3_title", "Warehouse / Export"), m: v.t("s3", "Received in warehouse or sent for export"), e: lastPlace,
      state: flow.stage === "complete" ? "done" : flow.stage === "loaded" || lastPlace ? "cur" : "todo",
    },
    {
      t: v.t("t_stock", "Stock"), m: v.t("s4", "Available to sell"), e: lastStock,
      state: flow.stage === "complete" ? (flow.stockQty > 0 || !lastPlace ? "done" : "skip") : flow.stockQty > 0 ? "cur" : "todo",
    },
  ];
  const STEP = {
    done: { dot: "border-[#22a45a] bg-[#22a45a] text-white", t: "text-[#15803d]", tag: "bg-[#e3f4ea] text-[#15803d]", text: `✓ ${v.t("tag_done", "Done")}`, top: "border-t-[#22a45a]" },
    cur: { dot: "border-[#1f5fd8] bg-white text-[#1f5fd8] ring-4 ring-[#e3ecff]", t: "text-[#1d4ed8]", tag: "bg-[#eaf1ff] text-[#1d4ed8]", text: `● ${v.t("tag_now", "Now")}`, top: "border-t-[#1f5fd8]" },
    todo: { dot: "border-[#dfe6f2] bg-[#eef2f9] text-[#7a8aa8]", t: "text-[#3a4566]", tag: "bg-[#f3f6fb] text-[#5d6b88]", text: v.t("tag_todo", "Not yet"), top: "border-t-[#dfe6f2]" },
    skip: { dot: "border-[#dfe6f2] bg-[#eef2f9] text-[#7a8aa8]", t: "text-[#3a4566]", tag: "bg-[#f3f6fb] text-[#5d6b88]", text: v.t("tag_skip", "Not needed"), top: "border-t-[#dfe6f2]" },
  } as const;

  const th = "border border-[#e3e9f3] bg-[#f6f8fc] px-1 py-2 font-bold text-[#2a3455]";
  const td = "border border-[#e9eef6] px-1 py-2 text-center font-semibold tabular-nums text-[#1b2540]";

  return (
    <div dir={s.dir} data-testid="lptv-page" data-stage={flow.stage} className="min-h-screen bg-gradient-to-b from-[#f4f7fd] to-[#eaf0fa] pb-6 text-[#1b2540]">
      <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 bg-[#123a8a] px-4 py-2 text-white">
        <nav className="flex min-w-0 flex-wrap items-center gap-x-3 text-[15px] font-bold">
          <Link href="/dashboard/purchase">{v.t("bc_purchase", "Purchase")}</Link>
          <span className="opacity-50">|</span>
          <Link href={listHref} className="opacity-90">{v.t("place_purchase", "Local Purchase")}</Link>
          <span className="opacity-50">|</span>
          <span className="opacity-90">{v.t("bc_transfer", "Transfer")}</span>
        </nav>
        <span className="flex-1" />
        <Link href={listHref} className="inline-flex min-h-9 items-center rounded-lg bg-white px-3.5 text-[13px] font-semibold text-[#0b3fa8]">⌕ {v.t("btn_search", "Search / Filter")}</Link>
        <Link href={listHref} aria-label={s.t("close", "Close")} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/35 bg-white/10">✕</Link>
      </div>

      <div className="space-y-3 p-3 sm:p-3.5">
        <header className="flex flex-wrap items-center gap-2.5">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="text-[19px] font-extrabold text-[#13204a]">🚚 {v.t("title", "Local Purchase — Transfer & Verification")}</h1>
            <p className="text-xs text-[#5d6b88]">{v.t("subtitle", "Check the voucher, then move the goods to Loading, Warehouse, Export or Stock. Every transfer is saved and shown here when the bill is opened again.")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={listHref} className={TOP_BTN}><span className="rtl:rotate-180">←</span> {v.t("btn_back", "Back to List")}</Link>
            <Link href={`/dashboard/purchase/local-purchase/${purchaseId}`} className={TOP_BTN}>👁 {v.t("btn_voucher", "View Voucher")}</Link>
            <button type="button" className={TOP_BTN} onClick={() => print()}>🖨 {v.t("btn_print", "Print")}</button>
            <JournalPrintButton
              variant="menu"
              title={v.t("report_title", "Transfer Report")}
              subtitle={reportSub}
              orientation="landscape"
              columns={reportCols}
              rows={history.map(toReport)}
              countryId={purchase.countryId}
              countryBranchId={purchase.countryBranchId}
              cityBranchId={purchase.cityBranchId}
            />
          </div>
        </header>

        {toast ? (
          <div role="status" data-testid="lptv-toast" data-kind={toast.kind}
            className={`sticky top-2 z-20 rounded-xl border px-4 py-2.5 text-[13px] font-bold shadow-md ${toast.kind === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-red-300 bg-red-50 text-red-800"}`}>
            {toast.text}
          </div>
        ) : null}

        <section className={`${CARD} grid grid-cols-2 items-center gap-3 px-4 py-3 md:grid-cols-3 xl:grid-cols-[repeat(5,minmax(0,1fr))_250px]`}>
          {([
            [v.t("h_voucher", "Voucher No."), voucherNo],
            [v.t("h_date", "Voucher Date"), dateFmt(purchase.transferDate)],
            [v.t("h_supplier", "Supplier"), supplier || "—"],
            [v.t("h_branch", "Branch"), purchase.branchName || purchase.countryName || "—"],
          ] as const).map(([l, val]) => (
            <div key={l} className="min-w-0">
              <small className="block text-[11px] font-semibold text-[#5d6b88]">{l}</small>
              <b className="text-sm [overflow-wrap:anywhere]">{val}</b>
            </div>
          ))}
          <div className="min-w-0">
            <small className="block text-[11px] font-semibold text-[#5d6b88]">{v.t("h_status", "Transfer Status")}</small>
            <span data-testid="lptv-status" className={`inline-block rounded-2xl border px-2.5 py-1 text-xs font-bold ${STATUS.tone}`}>{STATUS.text}</span>
          </div>
          <div className="min-w-0 rounded-xl border border-[#f3e2bd] bg-[#fffaf0] px-3 py-2">
            <small className="block text-[11px] font-semibold text-[#5d6b88]">{v.t("h_amount", "Total Final Amount")}</small>
            <b className="text-[17px] text-[#a16207]"><bdi>{cur} {fmt(finalCost)}</bdi></b>
          </div>
        </section>

        <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4" data-testid="lptv-steps">
          {steps.map((x, i) => {
            const k = STEP[x.state];
            return (
              <li key={x.t} data-state={x.state} className={`min-w-0 rounded-xl border border-[#dfe6f2] border-t-4 bg-white px-3.5 py-3 shadow-sm ${k.top}`}>
                <div className="flex items-center gap-2.5">
                  <span className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border-2 text-[13px] font-extrabold ${k.dot}`}>{x.state === "done" ? "✓" : i + 1}</span>
                </div>
                <div className={`mt-2 text-[13.5px] font-extrabold ${k.t}`}>{x.t}</div>
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-[#5d6b88]">
                  {x.m}
                  <br />
                  {v.t("on", "On")}: <b className="text-[#1b2540]">{dateFmt(x.e?.date)}</b> · {v.t("by", "By")}: <b className="text-[#1b2540]">{x.e?.by || "—"}</b>
                  {i === 1 || i === 2 ? <> · {v.t("f_no", "Transfer No.")}: <b className="text-[#1b2540] [overflow-wrap:anywhere]">{x.e?.no || "—"}</b></> : null}
                </div>
                <span className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-[10.5px] font-bold ${k.tag}`}>{k.text}</span>
              </li>
            );
          })}
        </ol>

        {last && !data.notPosted ? (
          <section className="flex flex-wrap items-center gap-3 rounded-xl border border-[#bfe5cf] bg-gradient-to-r from-[#effaf3] to-white px-4 py-3 rtl:bg-gradient-to-l">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#22a45a] text-xl font-extrabold text-white">✓</span>
            <div className="min-w-0 flex-1 basis-60">
              <b className="text-[15px] text-[#15803d]">
                {flow.stage === "complete" ? v.t("ban_done", "All goods of this bill are transferred") : flow.stage === "loaded" ? v.t("ban_loaded", "This bill was transferred to Loading") : v.t("ban_part", "Part of this bill is transferred")}
              </b>
              <p className="text-[12.5px] text-[#3a4566]">
                {v.t("f_no", "Transfer No.")} <b>{last.no}</b> · {v.t("f_date", "Transfer Date")} <b>{dateFmt(last.date)}</b> · {v.t("by", "By")} <b>{last.by || "—"}</b> · {v.t("f_qty_net", "Qty / Net Wt")} <b><bdi>{qtyFmt(last.qty)} / {wtFmt(last.net)}</bdi></b>
              </p>
            </div>
            <button type="button" className={TOP_BTN} onClick={viewHistory}>👁 {v.t("btn_view_transfer", "View Transfer")}</button>
            {flow.stage === "loaded" ? (
              <button type="button" className={`${TOP_BTN} !border-[#1f5fd8] !bg-[#1f5fd8] !text-white`} onClick={openNext}><span className="rtl:rotate-180">→</span> {v.t("btn_next_place", "Next: Warehouse / Export")}</button>
            ) : (
              <button type="button" className={TOP_BTN} onClick={() => print()}>🖨 {v.t("btn_report", "Print Transfer Report")}</button>
            )}
          </section>
        ) : null}

        {trade ? (
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
            <div>
              <div className="font-black text-amber-900">{s.t("trade_linked", "Linked Inter-Country Trade")} {trade.trade_ref}</div>
              <div className="text-amber-900/80">
                {trade.source_country_name} → {trade.dest_country_name} · <bdi>{qtyFmt(trade.qty)} · <CurrencyName code={trade.dest_currency} /> {fmt(trade.sale_amount_dest)}</bdi> · {s.t(`status_${trade.status}`, trade.status)}
              </div>
            </div>
            {trade.status === "in_transit" ? (
              <button type="button" className="min-h-9 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white"
                onClick={async () => {
                  const r = await api("POST", `/api/erp/inter-country-trades/${trade.id}`, { action: "receive" });
                  setToast(r.ok ? { kind: "ok", text: s.t("received_ok", "Goods received into stock.") } : { kind: "err", text: r.error });
                  if (r.ok) await load();
                }}>
                {s.t("confirm_receipt", "Confirm receipt")}
              </button>
            ) : null}
          </section>
        ) : null}

        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_356px]">
          <div className="order-2 min-w-0 space-y-3 xl:order-1">
            <div className="grid gap-3 md:grid-cols-3">
              <Card tone="blue" title={`📘 ${v.t("card_dr", "Purchase Account (DR)")}`}>
                <KV label={v.t("l_code", "Account Code")}>{purchase.purchaseAccountNo}</KV>
                <KV label={v.t("l_name", "Account Name")}>{purchase.purchaseAccountName}</KV>
                <KV label={v.t("h_branch", "Branch")}>{purchase.branchName}</KV>
                <KV label={v.t("l_currency", "Currency")}>{cur}</KV>
              </Card>
              <Card tone="purple" title={`📕 ${v.t("card_cr", "Supplier Account (CR)")}`}>
                <KV label={v.t("l_code", "Account Code")}>{purchase.salesAccountNo}</KV>
                <KV label={v.t("l_name", "Account Name")}>{purchase.salesAccountName}</KV>
                <KV label={v.t("l_country", "Country")}>{purchase.countryName}</KV>
                <KV label={v.t("l_currency", "Currency")}>{cur}</KV>
              </Card>
              <Card tone="teal" title={`🏢 ${v.t("card_supplier", "Supplier Details")}`}>
                <KV label={v.t("l_supplier", "Supplier Name")}>{supplier}</KV>
                <KV label={v.t("l_bill", "Bill No.")}>{purchase.manualBillNo}</KV>
                <KV label={v.t("l_country", "Country")}>{purchase.originCountryName || purchase.countryName}</KV>
                <KV label={v.t("l_contract", "Contract No.")}>{purchase.contractNo}</KV>
              </Card>
            </div>

            <section className={CARD}>
              <h2 className="border-b border-[#dfe6f2] bg-gradient-to-r from-[#f1f6ff] to-white px-3.5 py-2.5 text-[15px] font-extrabold text-[#0b3fa8] rtl:bg-gradient-to-l">📦 {v.t("goods_title", "Goods Details")}</h2>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px] 2xl:text-xs">
                  <thead>
                    <tr>
                      {[v.t("c_sr", "Sr."), v.t("c_goods", "Goods Name"), v.t("c_hs", "HS Code"), v.t("c_brand", "Brand"), v.t("c_size", "Size"), v.t("c_qty", "Qty"), v.t("c_unit", "Unit"), v.t("c_per", "KG / Unit"), v.t("c_gross", "Gross Wt"), v.t("c_waste", "Waste %"), v.t("c_net", "Net Wt"), v.t("c_price", "Price"), v.t("c_amount", "Amount"), v.t("c_vat", "VAT"), v.t("c_final", "Final Amount")].map((h, i) => (
                        <th key={h} className={`${th} ${i === 14 ? "!bg-[#e9f7ef] !text-[#14945a]" : ""}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className={td}>{i + 1}</td>
                        <td className={`${td} min-w-20 !text-start`}>{r.name}</td>
                        <td className={td}>{r.hs}</td><td className={td}>{r.brand}</td><td className={td}>{r.size}</td>
                        <td className={td}>{qtyFmt(r.qty)}</td><td className={td}>{r.unit}</td><td className={td}>{fmt(r.per)}</td>
                        <td className={td}>{fmt(r.gross)}</td><td className={td}>{fmt(r.gross > r.net ? ((r.gross - r.net) / r.gross) * 100 : 0)}</td><td className={td}>{fmt(r.net)}</td>
                        <td className={td}>{fmt(r.price)}</td><td className={td}>{fmt(r.amount)}</td><td className={td}>{fmt(r.vat)}</td>
                        <td className={`${td} !bg-[#f4fbf7] !text-[#14945a]`}>{fmt(r.final)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#f8faff] font-extrabold">
                      <td className={`${td} !text-end`} colSpan={5}>{v.t("total", "Total")}</td>
                      <td className={td}>{qtyFmt(sum("qty"))}</td><td className={td} colSpan={2} />
                      <td className={td}>{fmt(sum("gross"))}</td><td className={td} /><td className={td}>{fmt(sum("net"))}</td><td className={td} />
                      <td className={td}>{fmt(subTotal)}</td><td className={td}>{fmt(sum("vat"))}</td><td className={td}>{fmt(sum("final"))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            <div className="grid gap-3 md:grid-cols-3">
              <Card tone="amber" title={`💰 ${v.t("card_amount", "Amount Summary")}`}>
                <KV label={v.t("l_sub", "Sub Total")}>{money(subTotal)}</KV>
                <KV label={v.t("l_vat", "VAT Total")}>{money(vatTotal)}</KV>
                <KV label={v.t("l_freight", "Freight / Loading")}>{money(charges)}</KV>
                <KV label={v.t("l_round", "Round Off")}>{Math.abs(roundOff) < 1 ? money(Math.abs(roundOff) < 0.005 ? 0 : roundOff) : "—"}</KV>
                <KV label={v.t("l_grand", "Grand Total")}><bdi>{cur} {fmt(finalCost)}</bdi></KV>
              </Card>
              <Card tone="green" title={`💳 ${v.t("card_payment", "Payment Condition & Status")}`}>
                <KV label={v.t("l_term", "Payment Term")}><bdi>{purchase.paymentMode}</bdi></KV>
                <KV label={v.t("l_paid", "Paid")}>{money(paid)}</KV>
                <KV label={v.t("l_remaining", "Remaining Amount")}>{money(remaining)}</KV>
                <KV label={v.t("l_pstatus", "Payment Status")}>{remaining <= 0.005 && finalCost > 0 ? v.t("pay_full", "Paid") : paid > 0 ? v.t("pay_part", "Partly paid") : v.t("pay_none", "Not paid")}</KV>
              </Card>
              <Card tone="blue" title={`🚛 ${v.t("card_cond", "Loading / Transfer Conditions")}`}>
                <KV label={v.t("l_type", "Transaction Type")}>{v.t("place_purchase", "Local Purchase")}</KV>
                <KV label={v.t("l_from", "Loading From")}>{[purchase.cityName, purchase.countryName].filter(Boolean).join(", ")}</KV>
                <KV label={v.t("l_mode", "Transport Mode")}>{({ loading: v.t("t_loading", "Loading"), warehouse_transfer: v.t("t_warehouse", "Warehouse"), export: v.t("t_export", "Export") } as Record<string, string>)[stageForShippingMode(purchase.shippingMode) ?? ""] ?? purchase.shippingMode}</KV>
                <KV label={v.t("l_vehicle", "Vehicle / Truck No.")}>{lastLoading?.truck || purchase.truckNo}</KV>
                <KV label={v.t("l_at", "Receiving At")}>{lastPlace ? eventTo(lastPlace) : purchase.warehouseName}</KV>
              </Card>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Card tone="plain" title={`📄 ${v.t("card_terms", "Terms & Conditions")}`}><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{ld.reports?.final?.text || "—"}</p></Card>
              <Card tone="plain" title={`📝 ${v.t("card_remarks", "Remarks")}`}><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{purchase.remarks || "—"}</p></Card>
            </div>

            {(loadingStats.entries.length > 0 || (stageForShippingMode(purchase.shippingMode) === "loading" && loadingStats.remaining > 0)) ? (
        <section data-testid="gtj-loading-entries" className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-gradient-to-r from-[#e8f0fe] via-[#f1f5f9] to-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Clock className="h-4 w-4 text-[#1e4b8f]" />
              <h2 className="text-sm font-black text-[#0f2942]">{s.tGlobal("lent.title", "New Loading Entry")}</h2>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                {qtyFmt(loadingStats.loaded)} / {qtyFmt(loadingStats.booked)} {purchase?.quantityName || ""} · {s.tGlobal("lent.remaining", "remaining")}: {qtyFmt(loadingStats.remaining)}
              </span>
            </div>
            {loadingStats.remaining > 0 ? (
              <button
                type="button"
                data-testid="gtj-add-loading-btn"
                onClick={() => { setEditingEntry(null); setLoadingPanelOpen(true); }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1e4b8f] px-3 text-xs font-bold text-white shadow-2xs hover:bg-[#153668]"
              >
                <Plus className="h-3.5 w-3.5" />
                {s.tGlobal("lent.title", "New Loading Entry")}
              </button>
            ) : null}
          </div>

          <div className="overflow-x-auto">
            {loadingStats.entries.length > 0 ? (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100/90 text-[11px] font-black text-slate-700">
                    <th className="px-3 py-2.5 text-center">#</th>
                    <th className="px-3 py-2.5 text-start">{s.tGlobal("lent.f_loading_date", "Loading date")}</th>
                    <th className="px-3 py-2.5 text-start">{s.tGlobal("lent.f_truck_no", "Truck number")}</th>
                    <th className="px-3 py-2.5 text-start">{s.t("col_destination", "Destination")}</th>
                    <th className="px-3 py-2.5 text-end">{s.t("th_qty", "Qty")}</th>
                    <th className="px-3 py-2.5 text-end">{s.t("th_net_wt_kg", "Net Wt (Kg)")}</th>
                    <th className="px-3 py-2.5 text-center">{s.t("th_status", "Status")}</th>
                    <th className="px-3 py-2.5 text-start">{s.t("th_note", "Note")}</th>
                    <th className="px-3 py-2.5 text-center">{s.tGlobal("common.actions", "Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loadingStats.entries.map((entry: Json, idx: number) => {
                    const destObj = parseDestination(entry?.destination);
                    const statusKey = destObj
                      ? stockStatusOf(
                          { destination: destObj },
                          { received: Boolean(purchase?.warehouseTransferStatus === "completed") },
                        )
                      : "loaded";
                    const statusLabel = s.tGlobal(`lent.st_${statusKey}`, statusKey.replace("_", " "));
                    return (
                      <tr key={String(entry?.id || idx)} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2.5 text-center font-bold text-slate-700">{entry?.entryNo ?? idx + 1}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">{dateFmt(entry?.loadingDate || entry?.createdAt)}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">
                          <div>{entry?.truckNo || "—"}</div>
                          {(entry?.truckName || entry?.driverName) ? (
                            <div className="text-[11px] font-medium text-slate-500">
                              {[entry?.truckName, entry?.driverName].filter(Boolean).join(" · ")}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800">{describeEntryDestination(entry)}</td>
                        <td className="px-3 py-2.5 text-end font-black tabular-nums text-slate-900">
                          {qtyFmt(entry?.loadedQuantity)} {entry?.quantityName || purchase?.quantityName || ""}
                        </td>
                        <td className="px-3 py-2.5 text-end font-black tabular-nums text-slate-900">
                          {fmt(entry?.netWeight ?? 0)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            {statusLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-700">{entry?.remarks || "—"}</td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            data-testid="gtj-edit-loading-btn"
                            onClick={() => { setEditingEntry(entry); setLoadingPanelOpen(true); }}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                          >
                            <Pencil className="h-3 w-3" />
                            {s.tGlobal("common.edit", "Edit")}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
          </div>
        </section>
            ) : null}

            {/* Payment rule (owner 19-Dec-2026): expense bills of this bill open only after full payment */}
            <div className={`flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[12px] font-semibold ${remaining > 0.005 ? "border-rose-300 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`} data-testid="lptv-pay-message" role={remaining > 0.005 ? "alert" : undefined}>
              <span aria-hidden="true">{remaining > 0.005 ? "🔒" : "✅"}</span>
              <span className="min-w-0 flex-1">
                {remaining > 0.005
                  ? v.t("pay_msg_unpaid", "This bill is not fully paid. Unpaid: {amount}. Expense bills (Truck, Customs, Agent …) open after full payment.").replace("{amount}", `${cur} ${fmt(remaining)}`)
                  : v.t("pay_msg_paid", "Bill fully paid. Add its expense bills (Truck, Customs, Agent …) in the P/S Transfer Journal → ⋮ → Add Expense Bill.")}
              </span>
              <a href="/dashboard/purchase/purchase-transit-lane" className="rounded-lg border border-current px-2.5 py-1 text-[11px] font-bold" data-testid="lptv-expense-bills-link">{v.t("exp_bills_tx", "Expense Bills (TX)")}</a>
            </div>

            <section className={`${CARD} scroll-mt-4`} ref={historyRef} data-testid="lptv-history">
              <h2 className="flex flex-wrap items-center gap-x-3 border-b border-[#dfe6f2] bg-gradient-to-r from-[#f1f6ff] to-white px-3.5 py-2.5 text-[15px] font-extrabold text-[#0b3fa8] rtl:bg-gradient-to-l">
                🕘 {v.t("hist_title", "Transfer History")}
                <span className="text-xs font-semibold text-[#5d6b88]">{v.t("hist_hint", "Every transfer of this bill is saved here — nothing is lost when the bill is reopened.")}</span>
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px] 2xl:text-xs">
                  <thead><tr><th className={th}>#</th>{reportCols.map((c) => <th key={c.key} className={th}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {/* ONE transfer of this bill, shown in its steps (owner 19-Dec-2026): Local Purchase → Loading → Warehouse.
                        The steps are the same goods moving on — stock is counted once, never twice. */}
                    {history.length > 1 ? (
                      <tr className="bg-[#eef4ff]" data-testid="lptv-history-transfer">
                        <td className={td}><span className="inline-flex min-w-[4.5rem] justify-center whitespace-nowrap rounded-full bg-[#0b3fa8] px-2 py-0.5 text-[11px] font-extrabold text-white">{v.t("hist_step", "Transfer")} 1</span></td>
                        <td className={`${td} whitespace-nowrap font-mono font-bold text-[#0b3fa8]`} dir="ltr">{voucherNo || "—"}</td><td className={`${td} whitespace-nowrap`}>{dateFmt(history[0].e.date)}</td>
                        <td className={td} colSpan={2}>
                          <span className="inline-flex flex-wrap items-center gap-1 font-bold">
                            {[history[0].from, ...history.map((h) => h.to)].map((p, k) => <span key={k} className="inline-flex items-center gap-1">{k ? <span aria-hidden="true" className="rtl:rotate-180">→</span> : null}<span className="rounded-md bg-white px-1.5 py-0.5">{p}</span></span>)}
                          </span>
                        </td>
                        <td className={td}>{qtyFmt(history[0].e.qty)}</td><td className={td}>{wtFmt(history[0].e.gross)}</td><td className={td}>{wtFmt(history[0].e.net)}</td>
                        <td className={td}><span className={`inline-block whitespace-nowrap rounded-xl px-2 py-0.5 text-[11px] font-bold ${history[history.length - 1].tone}`}>{history[history.length - 1].status}</span></td>
                        <td className={`${td} !text-start text-[10.5px] font-semibold text-[#5d6b88]`} colSpan={2}>{v.t("hist_one_transfer", "One transfer in {n} steps — stock counted once.").replace("{n}", String(history.length))}</td>
                      </tr>
                    ) : null}
                    {history.map((h, i) => {
                      const t = h.e.kind === "other" ? (data.transfers as Json[]).find((x) => x.id === h.e.transferId) : null;
                      return (
                        <tr key={h.key} className={h.e === last ? "bg-[#f3fbf6]" : ""}>
                          {/* a step of the one transfer above: Step 1 = Local Purchase → Loading, Step 2 = Loading → Warehouse … */}
                          <td className={`${td} border-s-4 !border-s-[#9db8ef]`}><span className="inline-flex min-w-[4.5rem] justify-center whitespace-nowrap rounded-full bg-[#e8f0ff] px-2 py-0.5 text-[11px] font-extrabold text-[#0b3fa8]">{v.t("hist_substep", "Step {n}").replace("{n}", String(i + 1))}</span></td>
                          <td className={`${td} whitespace-nowrap font-mono font-bold text-[#0b3fa8]`} dir="ltr">{h.no || "—"}</td><td className={`${td} whitespace-nowrap`}>{dateFmt(h.e.date)}</td>
                          <td className={td}><span className="inline-block rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold">{h.from}</span></td>
                          <td className={td}><span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800"><span aria-hidden="true" className="rtl:rotate-180">→</span>{h.to}</span></td>
                          <td className={td}>{qtyFmt(h.e.qty)}</td><td className={td}>{wtFmt(h.e.gross)}</td><td className={td}>{wtFmt(h.e.net)}</td>
                          <td className={td}>
                            <span className={`inline-block whitespace-nowrap rounded-xl px-2 py-0.5 text-[11px] font-bold ${h.tone}`}>{h.status}</span>
                            {t?.status === "in_transit" ? (
                              <button type="button" className="mt-1 block min-h-8 w-full rounded-md bg-emerald-700 px-2 text-[11px] font-bold text-white"
                                onClick={async () => {
                                  const r = await api("POST", `/api/erp/goods-transfers/${t.id}`, { action: "receive" });
                                  setToast(r.ok ? { kind: "ok", text: s.t("received_ok", "Goods received into stock.") } : { kind: "err", text: r.error });
                                  if (r.ok) await load();
                                }}>{s.t("receive", "Receive")}</button>
                            ) : null}
                            {t && !isHold(h.e) && !t.sales_order_id && !t.trade && ["in_transit", "completed", "received"].includes(t.status) ? (
                              <button type="button" className="mt-1 block min-h-8 w-full rounded-md border border-red-200 px-2 text-[11px] font-bold text-red-700" onClick={() => setCancelling(t)}>{s.t("return", "Return")}</button>
                            ) : null}
                          </td>
                          <td className={`${td} [overflow-wrap:anywhere]`}>{h.e.note || "—"}</td><td className={td}>{h.e.by || "—"}</td>
                        </tr>
                      );
                    })}
                    {history.length ? null : <tr><td className={`${td} !py-5 !text-[#5d6b88]`} colSpan={11}>{v.t("hist_none", "No transfer yet.")}</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            {/* PR #491: the server ties every dispatch / receipt / correction / reversal to the original lot, so available + in transit never changes. */}
            {transferClosed ? null : (
              <WarehouseTransferPanel
                key={`${purchaseId}:${warehouseEntry?.lotId ?? ""}:${warehouseEntry?.warehouseId ?? ""}`}
                s={s} data={data} purchaseId={purchaseId} voucherNo={voucherNo} write={api}
                onDone={finishWarehouseAction} onReload={load} refreshing={loading} warehouseEntry={warehouseEntry}
              />
            )}
            {listedTransfers.length ? (
              <section className={CARD} data-testid="gtj-warehouse-transfers">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px] 2xl:text-xs">
                    <thead><tr>
                      <th className={th}>{s.t("col_no", "No.")}</th>
                      <th className={th}>{s.t("col_lot", "Lot")}</th>
                      <th className={th}>{s.t("col_purpose", "Purpose")}</th>
                      <th className={th}>{s.t("col_destination", "Destination")}</th>
                      <th className={th}>{s.t("col_qty", "Qty")}</th>
                      <th className={th}>{s.t("col_status", "Status")}</th>
                      <th className={th}>{s.tGlobal("common.actions", "Actions")}</th>
                    </tr></thead>
                    <tbody>
                      {listedTransfers.map((t: Json) => (
                        <tr key={t.id} data-testid="gtj-warehouse-transfer-row">
                          <td className={`${td} font-mono`} dir="ltr">{t.transfer_no || "—"}</td>
                          <td className={`${td} font-mono`} dir="ltr">{lotById.get(t.lot_id)?.lot_ref || "—"}</td>
                          <td className={td}>{warehouseTransferIntentLabel(s, t)}</td>
                          <td className={td}>{t.dest_warehouse_name || "—"}</td>
                          <td className={`${td} tabular-nums`} dir="ltr">{fmt(t.qty, 0)} {lotById.get(t.lot_id)?.unit_name ?? ""}</td>
                          <td className={td}>{t.status}</td>
                          <td className={td}>
                            <WarehouseHistoryMenu s={s} transfer={t}
                              canReverse={data.canApproveWarehouseCorrections === true}
                              canReceive={data.canReceiveWarehouseTransfers === true}
                              onOpen={setWarehouseAction} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
            {warehouseAction ? <WarehouseHistoryDialog
              s={s} action={warehouseAction} voucherNo={voucherNo} write={api}
              close={() => setWarehouseAction(null)} onDone={finishWarehouseAction}
            /> : null}
          </div>

          <div className="order-1 min-w-0 scroll-mt-4 xl:order-2" ref={panelRef}>
            <LocalPurchaseTransferPanel
              key={`${flow.stage}:${flow.events.length}:${flow.pending}:${flow.onTruck}`}
              s={v} purchaseId={purchaseId} data={data} flow={flow} last={last} next={next} setNext={setNext} api={api}
              eventFrom={eventFrom} eventTo={eventTo}
              onDone={async (text) => { setToast({ kind: "ok", text }); await load(); }}
              onError={(text) => setToast({ kind: "err", text })}
              onView={viewHistory} onPrint={print} onCancel={() => router.push(listHref)} onMore={() => setPicking(true)}
            />
          </div>
        </div>
      </div>

      {picking ? (
        <FullScreen s={s} title={s.t("pick_title", "Where will these goods go?")} onClose={() => setPicking(false)}>
          <p className="text-xs text-slate-500">{s.t("pick_hint", "Choose one purpose. Each opens its own linked form; nothing is posted until you confirm there.")}</p>
          {lots.flatMap((lot) => (lot.stock ?? []).filter((r: Json) => r.state === "available" && num(r.qty) > 0).map((row: Json) => (
            <section key={`${lot.id}${row.warehouse_id}${row.location_label}${row.rack_bin}`} className="space-y-2">
              <h3 className="text-xs font-black">{lot.goods_name} · <bdi>{qtyFmt(row.qty)}</bdi> · {placeLabel(row)}</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {PURPOSES.map(({ id, icon: Icon }) => (
                  <button key={id} type="button" onClick={() => { setForm({ purpose: id, lot, row }); setPicking(false); }}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-blue-500 hover:bg-blue-50">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                    <span>
                      <span className="block text-sm font-black">{purposeLabel(id)}</span>
                      <span className="block text-[11px] text-slate-500">{s.t(`purpose_${id}_desc`, "")}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )))}
        </FullScreen>
      ) : null}

      {form ? (
        <TransferForm
          s={s} purchaseId={purchaseId} data={data} purpose={form.purpose} lot={form.lot} row={form.row} placeLabel={placeLabel}
          onClose={() => setForm(null)}
          onDone={async (text) => { setForm(null); setNext(null); setToast({ kind: "ok", text }); await load(); }}
          onError={(text) => setToast({ kind: "err", text })}
        />
      ) : null}

      {loadingPanelOpen ? (
          <LoadingEntryPanel
            exportDetailsOptional
            open={true}
            onClose={() => { setLoadingPanelOpen(false); setEditingEntry(null); }}
            lang={s.lang}
            header={{
              billNo: voucherNo,
              goodsName: String(purchase?.goods || ""),
              unit: String(purchase?.quantityName || ""),
            }}
            booked={loadingStats.booked}
            loaded={editingEntry ? Math.max(0, loadingStats.loaded - Number(editingEntry.loadedQuantity || 0)) : loadingStats.loaded}
            entries={loadingStats.entries.map((e: Json): PanelEntry => {
              const destObj = parseDestination(e?.destination);
              return {
                id: String(e.id || e.loadingNumber || Math.random()),
                truckNo: String(e.truckNo || ""),
                truckName: e.truckName ? String(e.truckName) : undefined,
                driverName: e.driverName ? String(e.driverName) : undefined,
                loadingDate: String(e.loadingDate || ""),
                quantity: Number(e.loadedQuantity || 0),
                unit: String(e.quantityName || purchase?.quantityName || ""),
                gross: e.grossWeight != null ? Number(e.grossWeight) : undefined,
                net: e.netWeight != null ? Number(e.netWeight) : undefined,
                destination: destObj,
                status: destObj?.kind === "warehouse" && purchase?.warehouseTransferStatus === "completed" ? "in_warehouse" : String(e.status || "loaded"),
                createdAt: e.createdAt ? String(e.createdAt) : undefined,
              };
            })}
            billWeights={{
              gross: Number(purchase?.totalGrossWeight || 0),
              net: Number(purchase?.netWeight || 0),
            }}
            defaults={entryDefaults(editingEntry)}
            submitting={loadingPanelBusy}
            onSubmit={submitLoadingPanelEntry}
          />
        ) : null}

      {cancelling ? (
        <ActionModal
          s={s} transfer={cancelling} lot={lotById.get(cancelling.lot_id)} onClose={() => setCancelling(null)}
          onSubmit={async (reason) => {
            const r = await api("POST", `/api/erp/goods-transfers/${cancelling.id}`, { action: "cancel", reason });
            setToast(r.ok ? { kind: "ok", text: s.t("cancelled_ok", "Transfer reversed.") } : { kind: "err", text: r.error });
            if (r.ok) { setCancelling(null); await load(); }
          }}
        />
      ) : null}
    </div>
  );
}

function ActionModal({ s, transfer, lot, onClose, onSubmit }: { s: S; transfer: Json; lot: Json; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <FullScreen
      s={s}
      title={s.t("reverse_title", "Cancel / return transfer")}
      subtitle={`${transfer.transfer_no} · ${lot?.goods_name ?? ""} · ${qtyFmt(transfer.qty)}`}
      onClose={onClose}
      footer={
        <button type="button" disabled={reason.trim().length < 3 || busy} className="min-h-10 rounded-lg bg-blue-600 px-4 text-xs font-bold text-white disabled:opacity-50"
          onClick={async () => { setBusy(true); try { await onSubmit(reason); } finally { setBusy(false); } }}>
          {s.t("confirm_reverse", "Confirm reversal")}
        </button>
      }
    >
      <Field s={s} label={s.t("reason", "Reason")}>
        <textarea className={`${inputCls} h-24 py-2`} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </FullScreen>
  );
}

function TransferForm({
  s,
  purchaseId,
  data,
  purpose,
  lot,
  row,
  onClose,
  onDone,
  onError,
  placeLabel,
}: {
  s: S;
  purchaseId: string;
  data: Json;
  purpose: PurposeId;
  lot: Json;
  row: Json;
  onClose: () => void;
  onDone: (text: string) => Promise<void>;
  onError: (t: string) => void;
  placeLabel: (r: Json) => string;
}) {
  const router = useRouter();
  const idem = useRef(newKey());
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const maxQty = Number(row.qty);
  const [qty, setQty] = useState<string>(String(maxQty));
  const [notes, setNotes] = useState("");
  const [rack, setRack] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [branchId, setBranchId] = useState(data.branches?.[0]?.id ?? "");
  const [truck, setTruck] = useState("");
  const [driver, setDriver] = useState("");
  const [loadDate, setLoadDate] = useState(new Date().toISOString().slice(0, 10));
  const [provider, setProvider] = useState<{ id: string; text: string } | null>(null);
  const [pName, setPName] = useState("");
  const [pCity, setPCity] = useState("");
  const [pAddr, setPAddr] = useState("");
  // third-party warehouse location: the shared Location Management master (pCity keeps the printed city name)
  const [pLoc, setPLoc] = useState({ countryId: "", stateProvinceId: "", districtId: "", cityId: "" });
  const [pRef, setPRef] = useState("");
  const [pCharge, setPCharge] = useState("");
  const [pCur, setPCur] = useState(lot.currency_code || "");
  const [opts, setOpts] = useState<Json>(null);
  const [tBranch, setTBranch] = useState("");
  const [tCity, setTCity] = useState("");
  const [tWh, setTWh] = useState("");
  const [rate, setRate] = useState("");
  const [saleRate, setSaleRate] = useState("");
  const [lRecv, setLRecv] = useState<any>(null);
  const [lSales, setLSales] = useState<any>(null);
  const [lCogs, setLCogs] = useState<any>(null);
  const [lDestInv, setLDestInv] = useState<any>(null);
  const [lDestPay, setLDestPay] = useState<any>(null);
  const [mode, setMode] = useState("Road");
  const [confirmed, setConfirmed] = useState(false);

  const whs: Json[] = (data.warehouses ?? []).filter((w: Json) => w.country_id === lot.country_id);
  useEffect(() => {
    if (purpose !== "export_dgt_branch") return;
    void api("GET", `/api/erp/goods-transfers/trade-options?countryId=${lot.country_id}&lang=${s.lang}`).then((r) => {
      if (r.ok) setOpts(r.data);
    });
  }, [purpose, lot.country_id, s.lang]);

  const qn = Number(qty);
  const qtyOk = qn > 0 && qn <= maxQty + 0.00005;
  const tb = opts?.branches?.find((b: Json) => b.id === tBranch);
  const sourceAmt = qn * Number(saleRate || 0);
  const destAmt = sourceAmt * Number(rate || 0);
  const costAmt = (qn * Number(lot.original_cost)) / Number(lot.qty_purchased);

  const finish = async (r: { ok: boolean; data: Json; error: string }, okText: string) => {
    if (r.ok) await onDone(okText);
    else {
      setErr(r.error);
      onError(r.error);
    }
  };
  const submit = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setErr("");
    try {
      const J = `/api/erp/purchases/local-purchase/${purchaseId}/goods-transfer`;
      const source = {
        warehouseId: row.warehouse_id ?? null,
        label: row.location_label ?? "",
        rack: row.rack_bin ?? "",
      };
      if (purpose === "own_warehouse") {
        await finish(
          await api("POST", J, {
            lotId: lot.id,
            purpose,
            qty: qn,
            idempotencyKey: idem.current,
            source,
            dest: { warehouseId, rack },
            notes,
          }),
          s.t("done_own", "Stock moved. No financial entry was posted.")
        );
      } else if (purpose === "dgt_warehouse") {
        await finish(
          await api("POST", J, {
            lotId: lot.id,
            purpose,
            qty: qn,
            idempotencyKey: idem.current,
            source,
            dest: { warehouseId, countryBranchId: branchId, rack },
            transport: { truck, driver, loadingDate: loadDate },
            notes,
          }),
          s.t("done_dgt", "Dispatched. The quantity is In Transit until the destination receives it.")
        );
      } else if (purpose === "third_party_warehouse") {
        await finish(
          await api("POST", J, {
            lotId: lot.id,
            purpose,
            qty: qn,
            idempotencyKey: idem.current,
            source,
            provider: {
              accountId: provider?.id,
              name: pName,
              city: pCity,
              address: pAddr,
              countryId: pLoc.countryId || null,
              stateProvinceId: pLoc.stateProvinceId || null,
              cityId: pLoc.cityId || null,
              contractRef: pRef,
              storageCharge: pCharge === "" ? null : Number(pCharge),
              chargeCurrency: pCur,
            },
            notes,
          }),
          s.t("done_3p", "Goods placed with the third-party warehouse. They remain DGT stock.")
        );
      } else if (purpose === "hold") {
        await finish(
          await api("POST", J, { lotId: lot.id, purpose, qty: qn, idempotencyKey: idem.current, source, notes }),
          s.t("done_hold", "Recorded: the goods stay at their current location.")
        );
      } else if (purpose === "export_dgt_branch") {
        await finish(
          await api("POST", J, {
            lotId: lot.id,
            purpose,
            qty: qn,
            idempotencyKey: idem.current,
            source,
            destCountryBranchId: tBranch,
            destCityBranchId: tCity || null,
            destBranchCode: tb?.code ?? "",
            destWarehouseId: tWh,
            approvedExchangeRate: Number(rate),
            saleUnitRate: Number(saleRate),
            ledgers: {
              receivable: lRecv?.id,
              sales: lSales?.id,
              cogs: lCogs?.id,
              destInventory: lDestInv?.id,
              destPayable: lDestPay?.id,
            },
            transport: { mode, truck, driver, loadingDate: loadDate },
            notes,
          }),
          s.t("done_trade", "Inter-Country Trade created: source sale posted, destination purchase is In Transit.")
        );
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const title = s.t(`purpose_${purpose}`, PURPOSE_DEFAULTS[purpose]);
  const subtitle = `${lot.goods_name} · ${lot.lot_ref} · ${s.t("from", "From")}: ${placeLabel(row)}${
    row.rack_bin ? `/${row.rack_bin}` : ""
  } (${qtyFmt(maxQty)})`;

  if (purpose === "local_sale" || purpose === "export_customer") {
    const mode2 = purpose === "export_customer" ? "export" : "local";
    const url = `/dashboard/sales/new-sales-booking-order?lotId=${lot.id}&wh=${
      row.warehouse_id ?? ""
    }&rack=${encodeURIComponent(row.rack_bin ?? "")}&label=${encodeURIComponent(
      row.location_label ?? ""
    )}&mode=${mode2}`;
    return (
      <FullScreen
        s={s}
        title={title}
        subtitle={subtitle}
        onClose={onClose}
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold"
            >
              {s.t("close", "Close")}
            </button>
            <button
              type="button"
              onClick={() => router.push(url)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white"
            >
              {purpose === "export_customer"
                ? s.t("open_export_draft", "Open Export Sales Order")
                : s.t("open_sale_draft", "Open Local Sales Draft")}
            </button>
          </>
        }
      >
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-3 text-sm font-black">{s.t("prefill_title", "The sales form opens pre-filled with:")}</div>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-bold uppercase text-slate-500">{s.t("goods_lot", "Goods and lot")}</dt>
              <dd className="font-semibold">
                {lot.goods_name} · {lot.lot_ref}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase text-slate-500">
                {s.t("source_wh", "Source warehouse")}
              </dt>
              <dd className="font-semibold">
                {placeLabel(row)}
                {row.rack_bin ? `/${row.rack_bin}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase text-slate-500">{s.t("q_available", "Available")}</dt>
              <dd className="font-semibold">
                {qtyFmt(maxQty)} {lot.unit_name}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold uppercase text-slate-500">
                {s.t("cost_basis", "Cost / landed cost per unit")}
              </dt>
              <dd className="font-semibold">
                <CurrencyName code={lot.currency_code} /> {fmt(Number(lot.original_cost) / Number(lot.qty_purchased))} / {fmt(lot.unit_cost)}
              </dd>
            </div>
          </dl>
        </div>
      </FullScreen>
    );
  }

  const canSubmit =
    qtyOk &&
    !busy &&
    (purpose === "own_warehouse"
      ? !!warehouseId
      : purpose === "dgt_warehouse"
      ? !!warehouseId && !!branchId
      : purpose === "third_party_warehouse"
      ? !!provider &&
        !!pName.trim() &&
        !!pCity.trim() &&
        !!pAddr.trim() &&
        !!pRef.trim() &&
        pCharge !== "" &&
        !!pCur.trim()
      : purpose === "export_dgt_branch"
      ? !!tBranch &&
        !!tWh &&
        Number(rate) > 0 &&
        Number(saleRate) > 0 &&
        !!lRecv &&
        !!lSales &&
        !!lCogs &&
        !!lDestInv &&
        !!lDestPay &&
        confirmed
      : true);

  return (
    <FullScreen
      s={s}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          {err ? <span className="me-auto text-[11px] font-semibold text-red-600">{err}</span> : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold"
          >
            {s.t("close", "Close")}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void submit()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {purpose === "export_dgt_branch"
              ? s.t("confirm_trade", "Confirm & post trade")
              : s.t("confirm_transfer", "Confirm transfer")}
          </button>
        </>
      }
    >
      <Field
        s={s}
        label={s.t("qty_label", "Quantity to move")}
        hint={`${s.t("max", "Maximum")}: ${qtyFmt(maxQty)} ${lot.unit_name}`}
      >
        <input
          className={inputCls}
          type="number"
          min="0"
          step="any"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
      </Field>
      {!qtyOk ? (
        <p className="text-[11px] font-semibold text-red-600">
          {s.t("qty_err", "Enter a quantity greater than zero and not more than what is available at this place.")}
        </p>
      ) : null}

      {purpose === "own_warehouse" ? (
        <>
          <Field s={s} label={s.t("warehouse", "Warehouse (Warehouse Master)")}>
            <select className={inputCls} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">{s.t("select", "Select…")}</option>
              {whs.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.warehouse_code} — {w.warehouse_name}
                </option>
              ))}
            </select>
          </Field>
          <Field s={s} label={s.t("rack_dest", "Destination rack / bin (optional)")}>
            <input className={inputCls} value={rack} onChange={(e) => setRack(e.target.value)} />
          </Field>
        </>
      ) : null}

      {purpose === "dgt_warehouse" ? (
        <>
          <Field s={s} label={s.t("dest_branch", "Destination branch")}>
            <select className={inputCls} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {(data.branches ?? []).map((b: Json) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
          <Field s={s} label={s.t("dest_wh", "Destination warehouse")}>
            <select className={inputCls} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">{s.t("select", "Select…")}</option>
              {whs
                .filter((w) => w.id !== row.warehouse_id)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field s={s} label={s.t("truck", "Truck / vehicle")}>
              <input className={inputCls} value={truck} onChange={(e) => setTruck(e.target.value)} />
            </Field>
            <Field s={s} label={s.t("driver", "Driver")}>
              <input className={inputCls} value={driver} onChange={(e) => setDriver(e.target.value)} />
            </Field>
            <Field s={s} label={s.t("loading_date", "Loading date")}>
              <input
                className={inputCls}
                type="date"
                value={loadDate}
                onChange={(e) => setLoadDate(e.target.value)}
              />
            </Field>
          </div>
        </>
      ) : null}

      {purpose === "third_party_warehouse" ? (
        <>
          <Picker
            s={s}
            label={s.t("provider_account", "Warehouse provider account")}
            kind="account"
            countryId={lot.country_id}
            value={provider}
            onChange={(v) => {
              setProvider(v);
              if (v && !pName) setPName(v.text.split("—").slice(1).join("—").trim());
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field s={s} label={s.t("wh_name", "Warehouse name")}>
              <input className={inputCls} value={pName} onChange={(e) => setPName(e.target.value)} />
            </Field>
            <Field s={s} label={s.t("contract", "Contract / reference")}>
              <input className={inputCls} value={pRef} onChange={(e) => setPRef(e.target.value)} />
            </Field>
            <div className="sm:col-span-2" data-testid="third-party-warehouse-location">
              <LocationHierarchySelect
                lang={s.lang}
                showDistrict={false}
                value={pLoc}
                onChange={(v, meta) => {
                  setPLoc({ countryId: v.countryId, stateProvinceId: v.stateProvinceId, districtId: "", cityId: v.cityId });
                  setPCity(meta.city?.name ?? "");
                }}
              />
            </div>
            <Field s={s} label={s.t("address", "Address")}>
              <input className={inputCls} value={pAddr} onChange={(e) => setPAddr(e.target.value)} />
            </Field>
            <Field s={s} label={s.t("storage_charge", "Storage / handling charge")}>
              <input
                className={inputCls}
                type="number"
                min="0"
                step="any"
                value={pCharge}
                onChange={(e) => setPCharge(e.target.value)}
              />
            </Field>
            <Field s={s} label={s.t("charge_currency", "Charge currency")}>
              <input className={inputCls} value={pCur} onChange={(e) => setPCur(e.target.value.toUpperCase())} />
            </Field>
          </div>
        </>
      ) : null}

      {purpose === "export_dgt_branch" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field s={s} label={s.t("dest_branch", "Destination branch")}>
              <select
                className={inputCls}
                value={tBranch}
                onChange={(e) => {
                  setTBranch(e.target.value);
                  setTWh("");
                  setTCity("");
                }}
              >
                <option value="">{s.t("select", "Select…")}</option>
                {(opts?.branches ?? []).map((b: Json) => (
                  <option key={b.id} value={b.id}>
                    {b.country_name} — {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field s={s} label={s.t("branch_code", "Branch code")}>
              <input className={`${inputCls} bg-slate-100`} readOnly value={tb?.code ?? ""} />
            </Field>
            <Field s={s} label={s.t("dest_city", "Destination city branch (optional)")}>
              <select className={inputCls} value={tCity} onChange={(e) => setTCity(e.target.value)}>
                <option value="">—</option>
                {(opts?.cities ?? [])
                  .filter((c: Json) => c.country_branch_id === tBranch)
                  .map((c: Json) => (
                    <option key={c.id} value={c.id}>
                      {c.city_name || c.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field s={s} label={s.t("dest_wh", "Destination warehouse")}>
              <select className={inputCls} value={tWh} onChange={(e) => setTWh(e.target.value)}>
                <option value="">{s.t("select", "Select…")}</option>
                {(opts?.warehouses ?? [])
                  .filter((w: Json) => !tb || w.country_id === tb.country_id)
                  .map((w: Json) => (
                    <option key={w.id} value={w.id}>
                      {w.warehouse_code} — {w.warehouse_name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field s={s} label={`${s.t("sale_rate", "Inter-country sale rate")} (${lot.currency_code}/${lot.unit_name})`}>
              <input
                className={inputCls}
                type="number"
                min="0"
                step="any"
                value={saleRate}
                onChange={(e) => setSaleRate(e.target.value)}
              />
            </Field>
            <Field
              s={s}
              label={`${s.t("approved_rate", "Approved exchange rate")} (${lot.currency_code} → ${
                tb?.local_currency ?? "…"
              })`}
            >
              <input
                className={inputCls}
                type="number"
                min="0"
                step="any"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </Field>
            <Field s={s} label={s.t("ship_mode", "Transport mode")}>
              <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
                {["Road", "Sea", "Air", "Train"].map((m) => (
                  <option key={m} value={m}>
                    {s.t(`mode_${m.toLowerCase()}`, m)}
                  </option>
                ))}
              </select>
            </Field>
            <Field s={s} label={s.t("truck", "Truck / vehicle")}>
              <input className={inputCls} value={truck} onChange={(e) => setTruck(e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Picker
              s={s}
              label={s.t("l_recv", "Inter-country account (receivable) — source")}
              kind="ledger"
              countryId={lot.country_id}
              value={lRecv}
              onChange={setLRecv}
            />
            <Picker
              s={s}
              label={s.t("l_sales", "Export sales ledger — source")}
              kind="ledger"
              countryId={lot.country_id}
              value={lSales}
              onChange={setLSales}
            />
            <Picker
              s={s}
              label={s.t("cogs_ledger", "Cost of sales ledger")}
              kind="ledger"
              countryId={lot.country_id}
              value={lCogs}
              onChange={setLCogs}
            />
            {tb ? (
              <Picker
                s={s}
                label={s.t("l_dest_inv", "Inventory / purchase ledger — destination")}
                kind="ledger"
                countryId={tb.country_id}
                value={lDestInv}
                onChange={setLDestInv}
              />
            ) : null}
            {tb ? (
              <Picker
                s={s}
                label={s.t("l_dest_pay", "Intercompany payable — destination")}
                kind="ledger"
                countryId={tb.country_id}
                value={lDestPay}
                onChange={setLDestPay}
              />
            ) : null}
          </div>
          {Number(saleRate) > 0 && Number(rate) > 0 && qtyOk ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
              <div className="mb-2 font-black">{s.t("preview_title", "Balanced posting preview")}</div>
              <table className="w-full">
                <tbody>
                  <tr>
                    <td>{s.t("dr_recv", "DR  Inter-country receivable")}</td>
                    <td className={`font-mono ${s.textEnd}`}>
                      <CurrencyName code={lot.currency_code} /> {fmt(sourceAmt)}
                    </td>
                  </tr>
                  <tr>
                    <td>{s.t("cr_sales", "CR  Export sales")}</td>
                    <td className={`font-mono ${s.textEnd}`}>
                      <CurrencyName code={lot.currency_code} /> {fmt(sourceAmt)}
                    </td>
                  </tr>
                  <tr>
                    <td>{s.t("dr_cogs", "DR  Cost of sales")}</td>
                    <td className={`font-mono ${s.textEnd}`}>
                      <CurrencyName code={lot.currency_code} /> {fmt(costAmt)}
                    </td>
                  </tr>
                  <tr>
                    <td>{s.t("dr_dest_inv", "DR  Destination Inventory")}</td>
                    <td className={`font-mono ${s.textEnd}`}>
                      <CurrencyName code={tb?.local_currency} /> {fmt(destAmt)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              style={{ width: 18, height: 18, minWidth: 18, minHeight: 18 }}
              className="mt-0.5 shrink-0"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>
              {s.t(
                "confirm_check",
                "I confirm these goods, quantity, rate and accounts. This posts the source-country sale and cost once."
              )}
            </span>
          </label>
        </>
      ) : null}

      <Field s={s} label={s.t("notes", "Notes (optional)")}>
        <textarea className={`${inputCls} h-20 py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </FullScreen>
  );
}
