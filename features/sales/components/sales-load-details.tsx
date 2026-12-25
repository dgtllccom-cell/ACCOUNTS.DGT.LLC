"use client";

/**
 * Sales Loading — Load Details Form (owner developer brief, Dec 2026). The same layout as Purchase Loading, for a Sales Booking:
 * four cards (Branch & Bill + notify party, Purchase DR, Sales CR, Loading Summary), the 2-step New / Edit Loading form in the
 * LEFT panel (no popup, tables stay visible), Current Bill Loading Report and Loading History (View = A4 Bill of Loading, Edit,
 * New loading copying the shipping, Delete). Every saved loading reduces Remaining to Load. Loading never posts to the ledger.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRightLeft, Check, ChevronDown, Copy, Eye, FileText, MapPin, MoreVertical, Pencil, Plus, Ship, Trash2, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import { BookingRouteFields, type RouteLeg } from "@/features/location-master/components/booking-route-fields";
import { ShippingLinePicker } from "@/features/shipping/components/shipping-line-picker";
import type { LoadingOrder, LoadingRecord } from "@/lib/sales/loading-workflow";
import {
  MAX_ENTRY_COUNT, SALES_CONTAINER_SIZES, SALES_TRANSPORT_MODES, billLedger, billTotals, containerPayload, copyShipping, draftFromRecord,
  emptyContainer, emptyStep1, goodsWeight, isSea, loadingNo, remainingByLine, round, suggestNet, validateContainers, validateStep1,
  type LoadContainerDraft, type LoadIssue, type LoadStep1, type SalesTransportMode,
} from "@/lib/sales/load-details-model";
import { openBillOfLoading } from "@/lib/reports/open-bill-of-loading";
import { LoadingDocumentsDialog, type LoadingDocRequest } from "@/components/invoices/loading-documents";
import { LOADING_DOCUMENTS, salesLoadingOverride } from "@/lib/reports/trade-documents/loading-documents";
import { PS_JOURNAL_HANDOFF, PS_TRANSFER_DESTINATIONS, RESPONSIBILITIES, isModuleDestination, transferProblems, type TransferRequest, type TransferType } from "@/lib/purchases/lane-rules";
import { loadingShare, type LoadingFinance } from "@/lib/sales/loading-finance";

type Order = LoadingOrder & { readiness?: string; canLoad?: boolean; finance?: LoadingFinance | null };
const money = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
type CompanyLite = { id: string; name: string; country: string; city: string };
type Side = { account: { id: string; no: string; name: string; branch: string }; companies: CompanyLite[]; companyId: string | null };
type NotifyParty = { accountId: string; accountNo: string; accountName: string; companyId: string; companyName: string; location: string };
type BillParties = { dr: Side | null; cr: Side | null; notify: NotifyParty[]; branchCompany: { name: string; address?: string; phone?: string; email?: string; trn?: string } | null };
type Panel = { mode: "new" | "edit"; recordId?: string; step: 1 | 2; step1: LoadStep1; containers: LoadContainerDraft[]; showErrors: boolean };

const RTL = new Set(["ur", "ar", "fa", "ps"]);
const card = "rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900";
const input = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-950";
const label = "grid gap-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-500";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800";
const green = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const fmt = (v: number) => (Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: 3 }) : "–");
const day = (v?: string | null) => (v ? String(v).slice(0, 10) : "–");
const today = () => new Date().toISOString().slice(0, 10);
const recQty = (r: LoadingRecord) => r.goods.reduce((s, g) => s + (Number(g.quantity) || 0), 0);
const recW = (r: LoadingRecord, k: "gross" | "net") => r.goods.reduce((s, g) => s + (Number(g[k]) || 0), 0);
const errMessage = async (res: Response) => { try { const j = await res.json(); return j?.error?.message || j?.message || ""; } catch { return ""; } };

export function SalesLoadDetails({ order, records, canLoad, canManage, financials, onBack, onChanged, startNew = false, userName = "" }: {
  order: Order; records: LoadingRecord[]; canLoad: boolean; canManage: boolean; financials: boolean;
  onBack: () => void; onChanged: () => void | Promise<void>; startNew?: boolean; userName?: string;
}) {
  const activeLang = useActiveLanguage();
  const lang = activeLang || "en";
  const dir = RTL.has(lang) ? "rtl" : "ltr";
  const tt = useCallback((key: string, fallback: string, values?: Record<string, string | number>) => {
    let out = t(lang, `sld.${key}` as never, fallback);
    for (const [k, v] of Object.entries(values ?? {})) out = out.replace(`{${k}}`, String(v));
    return out;
  }, [lang]);
  const issueText = (i: LoadIssue) => `${i.container ? `${tt("container", "Container")} ${i.container}: ` : ""}${tt(i.key.replace(/^sld\./, ""), i.fallback, i.values)}`;

  const contract = useMemo(() => order.goods.reduce((s, g) => s + g.quantity, 0), [order.goods]);
  const totals = billTotals(contract, records);
  const ledger = useMemo(() => billLedger(contract, records), [contract, records]);
  const unit = order.goods[0]?.unit || "";
  const contractGross = order.goods.reduce((s, g) => s + g.gross, 0);
  const contractNet = order.goods.reduce((s, g) => s + g.net, 0);
  const contractAmount = order.goods.reduce((s, g) => s + g.amount, 0);
  const fin = financials ? order.finance ?? null : null;
  const latest = [...records].sort((a, b) => (Number(b.entry_no) || 0) - (Number(a.entry_no) || 0))[0];

  const [panel, setPanel] = useState<Panel | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const [notice, setNotice] = useState("");
  const [entriesOpen, setEntriesOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<LoadingRecord | null>(null);
  const [bill, setBill] = useState<BillParties | null>(null);
  const [pin, setPin] = useState<"dr" | "cr" | null>(null);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [transferFor, setTransferFor] = useState<LoadingRecord | null>(null);
  const [docReq, setDocReq] = useState<LoadingDocRequest | null>(null);
  const [destinationLink, setDestinationLink] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const loadBill = useCallback(async () => {
    try {
      const res = await fetch(`/api/erp/sales/loading/bill?orderId=${encodeURIComponent(order.id)}&lang=${lang}`, { cache: "no-store" });
      if (res.ok) setBill((await res.json())?.data ?? null);
    } catch { /* cards show "–" */ }
  }, [order.id, lang]);
  useEffect(() => { void loadBill(); }, [loadBill]);

  const saveParties = async (patch: Partial<{ drCompanyId: string | null; crCompanyId: string | null; notify: NotifyParty[] }>) => {
    const res = await fetch("/api/erp/sales/loading/bill", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: order.id, ...patch }) });
    if (!res.ok) { setServerError((await errMessage(res)) || tt("e_save_parties", "Could not save the bill parties.")); return false; }
    await loadBill();
    return true;
  };

  const openLine = order.goods.find((g) => (remainingByLine(order.goods, records).get(g.line) ?? 0) > 1e-8)?.line ?? order.goods[0]?.line ?? 0;
  const focusPanel = () => setTimeout(() => {
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlight(true); setTimeout(() => setHighlight(false), 1600);
  }, 30);
  const startNewLoading = (from?: LoadingRecord) => {
    if (!canLoad || totals.remaining <= 1e-8) return;
    const base: LoadStep1 = from ? copyShipping(from.details, today(), from.received_date) : {
      ...emptyStep1(), loadingDate: today(),
      loadingCountry: order.loadingCountry, loadingCountryId: order.loadingCountryId, loadingPort: order.loadingPort, loadingLocationId: order.loadingLocationId,
      receivedCountry: order.receivedCountry, receivedCountryId: order.receivedCountryId, receivedPort: order.receivedPort, receivedLocationId: order.receivedLocationId,
      loadingMode: order.loadingMode, receivingMode: order.receivingMode,
      transportMode: (SALES_TRANSPORT_MODES as readonly string[]).includes(order.shippingMode) ? (order.shippingMode as SalesTransportMode) : "By Sea",
      vessel: order.vessel, voyage: order.voyage, shippingLine: order.shippingLine,
    };
    setServerError(""); setNotice("");
    setPanel({ mode: "new", step: 1, step1: { ...base, entryCount: 1 }, containers: [emptyContainer(openLine, from?.container_type && (SALES_CONTAINER_SIZES as readonly string[]).includes(from.container_type) ? from.container_type : "40 FT")], showErrors: false });
    focusPanel();
  };
  const startEdit = (r: LoadingRecord) => {
    if (!canManage) return;
    const d = draftFromRecord(r as never);
    setServerError(""); setNotice("");
    setPanel({ mode: "edit", recordId: r.id, step: 1, step1: d.step1, containers: d.containers, showErrors: false });
    focusPanel();
  };
  const startedRef = useRef(false);
  useEffect(() => { if (startNew && !startedRef.current) { startedRef.current = true; startNewLoading(); } });

  const remaining = useMemo(() => remainingByLine(order.goods, records, panel?.mode === "edit" ? panel.recordId : undefined), [order.goods, records, panel?.mode, panel?.recordId]);
  const taken = useMemo(() => new Set(records.filter((r) => r.id !== panel?.recordId).map((r) => r.container_number)), [records, panel?.recordId]);
  const step1Issues = panel ? validateStep1(panel.step1) : [];
  const step2Issues = panel ? validateContainers(panel.containers, { transportMode: panel.step1.transportMode, remainingByLine: remaining, takenContainers: taken }) : [];
  const draftQty = panel ? panel.containers.reduce((s, c) => s + (Number(c.quantity) || 0), 0) : 0;

  const setStep1 = (patch: Partial<LoadStep1>) => setPanel((p) => {
    if (!p) return p;
    const step1 = { ...p.step1, ...patch };
    let containers = p.containers;
    if (patch.entryCount && patch.entryCount !== p.containers.length) {
      containers = Array.from({ length: patch.entryCount }, (_, i) => p.containers[i] ?? emptyContainer(openLine, p.containers[0]?.size || "40 FT"));
    }
    return { ...p, step1, containers };
  });
  const setContainer = (i: number, patch: Partial<LoadContainerDraft>) => setPanel((p) => {
    if (!p) return p;
    const containers = p.containers.map((c, j) => {
      if (j !== i) return c;
      const next = { ...c, ...patch };
      if (("gross" in patch || "tare" in patch) && !("net" in patch)) next.net = suggestNet(next.gross, next.tare) || next.net;
      return next;
    });
    return { ...p, containers };
  });
  const prefillWeights = (i: number) => setPanel((p) => {
    if (!p) return p;
    const c = p.containers[i];
    const line = order.goods.find((g) => g.line === c.line);
    const q = Number(c.quantity);
    if (!line || !(q > 0) || c.gross || !(line.quantity > 0) || !(line.gross > 0)) return p;
    const gross = round((line.gross / line.quantity) * q), net = round(((line.net || line.gross) / line.quantity) * q);
    return { ...p, containers: p.containers.map((x, j) => (j === i ? { ...x, gross: String(gross), net: String(net), tare: String(round(gross - net)) } : x)) };
  });

  const next = () => setPanel((p) => (p ? (validateStep1(p.step1).length ? { ...p, showErrors: true } : { ...p, step: 2, showErrors: false }) : p));
  const save = async () => {
    if (!panel) return;
    if (step1Issues.length || step2Issues.length) { setPanel({ ...panel, showErrors: true, step: step1Issues.length ? 1 : 2 }); return; }
    setSaving(true); setServerError("");
    try {
      const payloads = panel.containers.map((c) => containerPayload(panel.step1, c));
      const res = panel.mode === "edit" && panel.recordId
        ? await fetch(`/api/erp/sales/loading/${panel.recordId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ container: payloads[0] }) })
        : await fetch("/api/erp/sales/loading", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "booking", orderId: order.id, containers: payloads }) });
      if (!res.ok) { setServerError((await errMessage(res)) || tt("e_save", "Could not save the loading. Check the fields and try again.")); return; }
      setNotice(panel.mode === "edit" ? tt("updated", "Loading updated") : tt("saved", "Loading saved"));
      setPanel(null);
      await onChanged();
    } catch { setServerError(tt("e_save", "Could not save the loading. Check the fields and try again.")); } finally { setSaving(false); }
  };
  const doDelete = async (r: LoadingRecord) => {
    setSaving(true); setServerError("");
    try {
      const res = await fetch(`/api/erp/sales/loading/${r.id}`, { method: "DELETE" });
      if (!res.ok) { setServerError((await errMessage(res)) || tt("e_delete", "Could not delete the loading.")); return; }
      setConfirmDelete(null); setNotice(tt("deleted", "Loading deleted — the quantity is back in Remaining to Load"));
      if (panel?.recordId === r.id) setPanel(null);
      await onChanged();
    } finally { setSaving(false); }
  };

  const companyOf = (side: Side | null | undefined) => side?.companies.find((c) => c.id === side.companyId) ?? null;
  const viewBill = (r: LoadingRecord) => {
    const row = ledger.find((l) => l.id === r.id);
    const lineOf = (n: number) => order.goods.find((g) => g.line === n);
    const loc = (c: CompanyLite | null) => (c ? [c.city, c.country].filter(Boolean).join(", ") : "");
    const dr = companyOf(bill?.dr), cr = companyOf(bill?.cr);
    openBillOfLoading({
      company: bill?.branchCompany ?? null, billNo: loadingNo(r.entry_no), billDate: day(r.loading_date),
      blNo: String(r.details.bl ?? ""), blDate: String(r.details.blDate ?? ""), bookingNo: order.bookingNo,
      vessel: String(r.details.vessel ?? ""), voyage: String(r.details.voyage ?? ""), shippingLine: String(r.details.shippingLine ?? ""),
      loadingCountry: String(r.details.loadingCountry ?? ""), loadingPort: String(r.details.loadingPort ?? ""), loadingDate: day(r.loading_date),
      receivedCountry: String(r.details.receivedCountry ?? ""), receivedPort: String(r.details.receivedPort ?? ""), receivedDate: r.received_date ? day(r.received_date) : "",
      shipper: dr ? { name: dr.name, location: loc(dr) } : bill?.dr ? { name: bill.dr.account.name } : null,
      consignee: cr ? { name: cr.name, location: loc(cr) } : bill?.cr ? { name: bill.cr.account.name } : null,
      notify: (bill?.notify ?? []).map((n) => ({ name: n.companyName, location: n.location })),
      rows: r.goods.map((g) => {
        const line = lineOf(g.line);
        const per = (k: "gross" | "net") => (line && line.quantity > 0 && line[k] > 0 ? round(line[k] / line.quantity) : 0);
        return { containerNo: r.container_number, seal: String(r.details.seal ?? ""), goods: g.goods || line?.goods || "", size: r.container_type, qtyName: g.unit || line?.unit || unit,
          qtyNo: Number(g.quantity) || 0, perGross: per("gross"), perNet: per("net"), gross: Number(g.gross) || 0, net: Number(g.net) || 0 };
      }),
      unit, contractQty: contract, loadedUpTo: row ? round(contract - row.balanceAfter) : totals.loaded, balance: row ? row.balanceAfter : totals.remaining,
      preparedBy: r.created_by_name || userName,
    });
  };

  const statusTone = totals.status === "loaded" ? "bg-emerald-100 text-emerald-800" : totals.status === "partial" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700";
  const statusText = totals.status === "loaded" ? tt("st_loaded", "Loaded") : totals.status === "partial" ? `${tt("st_partial", "Partial")} ${totals.percent}%` : tt("st_pending", "Pending");
  const issues = panel?.showErrors ? (panel.step === 1 ? step1Issues : [...step1Issues, ...step2Issues]) : [];

  return (
    <div dir={dir} className="space-y-4" data-testid="sales-load-details">
      <div className={cn(card, "flex flex-wrap items-center gap-2")}>
        <button type="button" onClick={onBack} className={btn}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{tt("back", "Back")}</button>
        <div className="me-auto min-w-0">
          <h1 className="text-base font-black text-slate-800 dark:text-slate-100">{tt("title", "Load Details Form")}</h1>
          <p className="break-words text-[11px] font-semibold text-slate-500">{tt("subtitle", "Sales booking {no} — loading quantity, checking, B/L, container and weight details", { no: order.bookingNo })}</p>
        </div>
        <button type="button" data-testid="sld-new" className={green} disabled={!canLoad || totals.remaining <= 1e-8} title={totals.remaining <= 1e-8 ? tt("fully_loaded", "Bill is fully loaded") : undefined} onClick={() => startNewLoading()}>
          <Plus className="h-3.5 w-3.5" />{tt("new_loading", "New Loading")}
        </button>
      </div>
      {notice && <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">{notice}
        {destinationLink && <a href={destinationLink} data-testid="sld-open-destination" className="rounded-md bg-emerald-600 px-2 py-1 text-white hover:bg-emerald-700">{t(lang, "plane.open_destination" as never, "Open in Destination Module")} ↗</a>}</p>}
      {serverError && !panel && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{serverError}</p>}

      <div className={cn("grid items-start gap-4", panel ? "lg:grid-cols-[380px_minmax(0,1fr)]" : "grid-cols-1")}>
        {panel && (
          <div ref={panelRef} data-testid="sld-panel" className={cn("rounded-xl border-2 border-emerald-300 bg-emerald-50/40 p-3.5 shadow-sm transition dark:border-emerald-700 dark:bg-emerald-950/20", highlight && "ring-4 ring-emerald-300/60")}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-xs font-black uppercase tracking-widest text-emerald-800 dark:text-emerald-200">
                {panel.mode === "edit" ? tt("edit_title", "Edit Loading {no}", { no: loadingNo(records.find((r) => r.id === panel.recordId)?.entry_no) }) : tt("new_title", "New Loading (Step {n} of 2)", { n: panel.step })}
              </h2>
              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">{tt("step_badge", "Step {n}/2", { n: panel.step })}</span>
            </div>
            <div className="mb-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex justify-between text-[11px] font-bold"><span className="text-blue-700 dark:text-blue-300">{order.bookingNo}</span><span>{order.goods.map((g) => g.goods).filter(Boolean).join(", ")}</span></div>
              <div className="mt-1.5 grid grid-cols-3 gap-1 text-center text-[10px] font-bold uppercase text-slate-500">
                <div>{tt("contract_qty", "Contract Qty")}<b className="block text-sm text-slate-800 dark:text-slate-100">{fmt(totals.contract)}</b></div>
                <div>{tt("loaded", "Loaded")}<b className="block text-sm text-emerald-700">{fmt(totals.loaded)}</b></div>
                <div>{tt("remaining", "Remaining")}<b className="block text-sm text-rose-700">{fmt(totals.remaining)}</b></div>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${totals.percent}%` }} /></div>
              <p className="mt-1 text-[10px] font-semibold text-slate-500">{tt("entry_n", "Entry #{n}", { n: records.length + (panel.mode === "new" ? 1 : 0) })} · {tt("entries_done", "{n} completed, {r} {u} remaining", { n: records.length, r: fmt(totals.remaining), u: unit })}</p>
            </div>

            {panel.step === 1 ? (
              <div className="grid gap-2.5">
                {panel.mode === "new" && (
                  <label className={label}>{tt("entry_count", "Entry count (containers in this loading)")}
                    <select className={input} value={panel.step1.entryCount} onChange={(e) => setStep1({ entryCount: Number(e.target.value) })}>
                      {Array.from({ length: MAX_ENTRY_COUNT }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? tt("entry", "Entry") : tt("entries", "Entries")}</option>)}
                    </select>
                  </label>
                )}
                <BookingRouteFields side="loading" shippingMode={panel.step1.loadingMode || panel.step1.transportMode} onModeChange={(mode) => setStep1({ loadingMode: mode })} testId="sld-loading"
                  value={{ countryId: panel.step1.loadingCountryId, countryName: panel.step1.loadingCountry, locationId: panel.step1.loadingLocationId, locationName: panel.step1.loadingPort }}
                  onChange={(l: RouteLeg) => setStep1({ loadingCountryId: l.countryId, loadingCountry: l.countryName, loadingLocationId: l.locationId, loadingPort: l.locationName })} />
                <BookingRouteFields side="receiving" shippingMode={panel.step1.receivingMode || panel.step1.transportMode} onModeChange={(mode) => setStep1({ receivingMode: mode })} testId="sld-receiving"
                  value={{ countryId: panel.step1.receivedCountryId, countryName: panel.step1.receivedCountry, locationId: panel.step1.receivedLocationId, locationName: panel.step1.receivedPort }}
                  onChange={(l: RouteLeg) => setStep1({ receivedCountryId: l.countryId, receivedCountry: l.countryName, receivedLocationId: l.locationId, receivedPort: l.locationName })} />
                <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                  <label className={label}>{tt("loading_date", "Loading date")} *<input type="date" className={input} value={panel.step1.loadingDate} onChange={(e) => setStep1({ loadingDate: e.target.value })} /></label>
                  <label className={label}>{tt("receiving_date", "Receiving date")}<input type="date" className={input} min={panel.step1.loadingDate || undefined} value={panel.step1.receivedDate} onChange={(e) => setStep1({ receivedDate: e.target.value })} /></label>
                </div>
                <div className="mt-1 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-black uppercase text-slate-600"><span>● {tt("transportation", "Transportation")}</span><span className="text-blue-700">{panel.step1.transportMode}</span></div>
                  <div className="grid gap-2">
                    <label className={label}>{tt("transport_mode", "Transport mode")} *
                      <select className={input} value={panel.step1.transportMode} onChange={(e) => setStep1({ transportMode: e.target.value as SalesTransportMode })}>
                        {SALES_TRANSPORT_MODES.map((m) => <option key={m} value={m}>{tt(`mode_${m.split(" ")[1].toLowerCase()}`, m)}</option>)}
                      </select>
                    </label>
                    <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                      <label className={label}>{tt("bl_number", "B/L number")}{isSea(panel.step1.transportMode) ? " *" : ""}<input className={input} value={panel.step1.bl} placeholder="BL12345" onChange={(e) => setStep1({ bl: e.target.value })} /></label>
                      <label className={label}>{tt("vessel", "Vessel name")}{isSea(panel.step1.transportMode) ? " *" : ""}<input className={input} value={panel.step1.vessel} placeholder="MSC Anna" onChange={(e) => setStep1({ vessel: e.target.value })} /></label>
                      <label className={label}>{tt("voyage", "Voyage no.")}<input className={input} value={panel.step1.voyage} placeholder="024E" onChange={(e) => setStep1({ voyage: e.target.value })} /></label>
                      <label className={label}>{tt("bl_date", "B/L date")}{isSea(panel.step1.transportMode) ? " *" : ""}<input type="date" className={input} value={panel.step1.blDate} onChange={(e) => setStep1({ blDate: e.target.value })} /></label>
                    </div>
                    <ShippingLinePicker label={tt("shipping_line", "Shipping line")} value={panel.step1.shippingLineId} onValueChange={async (id) => {
                      setStep1({ shippingLineId: id });
                      if (!id) return;
                      try { const j = await (await fetch(`/api/erp/shipping-lines/${id}`)).json(); if (j?.shippingLine?.name) setStep1({ shippingLine: j.shippingLine.name }); } catch { /* name stays */ }
                    }} />
                    {panel.step1.shippingLine && !panel.step1.shippingLineId && <p className="text-[10px] font-semibold text-slate-500">{tt("from_booking", "From booking")}: {panel.step1.shippingLine}</p>}
                    <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                      <label className={label}>{tt("departure", "Departure date")}<input type="date" className={input} value={panel.step1.departureDate} onChange={(e) => setStep1({ departureDate: e.target.value })} /></label>
                      <label className={label}>{tt("arrival", "Expected arrival")}<input type="date" className={input} min={panel.step1.departureDate || undefined} value={panel.step1.expectedArrival} onChange={(e) => setStep1({ expectedArrival: e.target.value })} /></label>
                    </div>
                    <label className={label}>{tt("transport_remarks", "Transport remarks")}<input className={input} value={panel.step1.transportRemarks} onChange={(e) => setStep1({ transportRemarks: e.target.value })} /></label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-2 text-[11px] dark:border-blue-900 dark:bg-blue-950/30" data-testid="sld-so-status">
                  <div className="mb-1 font-black uppercase text-blue-800 dark:text-blue-200">{tt("so_items_status", "SO items status")}</div>
                  {order.goods.map((g) => {
                    const free = remaining.get(g.line) ?? 0;
                    const typed = panel.containers.filter((c) => c.line === g.line).reduce((s, c) => s + (Number(c.quantity) || 0), 0);
                    return <div key={g.line} className="flex justify-between gap-2 font-semibold"><span>{g.goods} <span className="text-slate-500">{[g.brand, g.size].filter(Boolean).join(" / ")}</span></span>
                      <span dir="ltr">{tt("loaded", "Loaded")} {fmt(round(g.quantity - free + typed))} · <b className={free - typed < -1e-8 ? "text-rose-700" : "text-emerald-700"}>{tt("balance", "Balance")} {fmt(round(free - typed))}</b></span></div>;
                  })}
                </div>
                {panel.containers.map((c, i) => {
                  const line = order.goods.find((g) => g.line === c.line);
                  const perGross = line && line.quantity > 0 ? line.gross / line.quantity : 0;
                  const perNet = line && line.quantity > 0 ? line.net / line.quantity : 0;
                  return (
                    <fieldset key={i} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900" data-testid={`sld-container-${i + 1}`}>
                      <legend className="px-1 text-[10px] font-black uppercase text-emerald-700">{tt("container_n_of", "Container {n} of {total}", { n: i + 1, total: panel.containers.length })}</legend>
                      {order.goods.length > 1 ? (
                        <label className={label}>{tt("goods", "Goods")}<select className={input} value={c.line} onChange={(e) => setContainer(i, { line: Number(e.target.value) })}>{order.goods.map((g) => <option key={g.line} value={g.line}>{[g.goods, g.brand, g.size].filter(Boolean).join(" / ")}</option>)}</select></label>
                      ) : (
                        <div className="text-[11px] font-bold">{tt("goods", "Goods")}: {[line?.goods, line?.brand, line?.size].filter(Boolean).join(" / ")} <span className="font-semibold text-slate-500">({tt("from_booking_ro", "from Sales Booking, read-only")})</span></div>
                      )}
                      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                        <label className={label}>{tt("quantity", "Quantity")} ({line?.unit || unit}) *<input inputMode="decimal" className={input} value={c.quantity} onChange={(e) => setContainer(i, { quantity: e.target.value })} onBlur={() => prefillWeights(i)} /></label>
                        <div className={label}>{tt("goods_weight", "Goods weight (info)")}<div className="flex h-9 items-center rounded-lg bg-slate-100 px-2.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{fmt(goodsWeight(Number(c.quantity), perGross, Math.max(0, perGross - perNet)))} KG</div></div>
                        <label className={label}>{tt("container_no", "Container no.")} *<input className={cn(input, "uppercase")} value={c.containerNo} placeholder="CAAU8020851" onChange={(e) => setContainer(i, { containerNo: e.target.value.toUpperCase() })} /></label>
                        <label className={label}>{tt("size", "Container size / type")} *<select className={input} value={c.size} onChange={(e) => setContainer(i, { size: e.target.value })}>{SALES_CONTAINER_SIZES.map((sz) => <option key={sz} value={sz}>{sz}</option>)}</select></label>
                        <label className={label}>{tt("seal_no", "Seal no.")} *<input className={input} value={c.seal} onChange={(e) => setContainer(i, { seal: e.target.value })} /></label>
                        <label className={label}>{tt("gross_kg", "Gross (kg)")} *<input inputMode="decimal" className={input} value={c.gross} onChange={(e) => setContainer(i, { gross: e.target.value })} /></label>
                        <label className={label}>{tt("tare_kg", "Tare (kg)")}<input inputMode="decimal" className={input} value={c.tare} onChange={(e) => setContainer(i, { tare: e.target.value })} /></label>
                        <label className={label}>{tt("net_kg", "Net (kg)")} *<input inputMode="decimal" className={input} value={c.net} onChange={(e) => setContainer(i, { net: e.target.value })} /></label>
                      </div>
                      <label className={label}>{tt("loading_note", "Loading note")}<input className={input} value={c.note} onChange={(e) => setContainer(i, { note: e.target.value })} /></label>
                    </fieldset>
                  );
                })}
                {financials && order.finalCurrency && <p className="text-[10px] font-semibold text-slate-500">{tt("booking_amount", "Booking amount (read-only)")}: <span dir="ltr">{order.finalCurrency} {fmt(round(contractAmount, 2))}</span> — {tt("amount_note", "currency, rate and amounts belong to Sales Booking / Payment Journal")}</p>}
              </div>
            )}

            {(issues.length > 0 || serverError) && (
              <div role="alert" data-testid="sld-errors" className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-[11px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                {issues.length > 0 && <div className="mb-1 font-black">{tt("fix_points", "Please fix these points:")} {issues.length}</div>}
                <ul className="list-disc space-y-0.5 ps-4">{issues.map((i, k) => <li key={k}>{issueText(i)}</li>)}{serverError && <li>{serverError}</li>}</ul>
              </div>
            )}
            <div className="mt-3 flex flex-wrap justify-between gap-2">
              <button type="button" className={btn} onClick={() => { setPanel(null); setServerError(""); }}>{panel.mode === "edit" ? tt("cancel_edit", "Cancel edit") : tt("cancel", "Cancel")}</button>
              <div className="flex gap-2">
                {panel.step === 2 && <button type="button" className={btn} onClick={() => setPanel({ ...panel, step: 1 })}>← {tt("prev", "Back")}</button>}
                {panel.step === 1
                  ? <button type="button" data-testid="sld-next" className={green} onClick={next}>{tt("next_step", "Next Step")} →</button>
                  : <button type="button" data-testid="sld-save" className={green} disabled={saving} onClick={() => void save()}>{saving ? tt("saving", "Saving…") : panel.mode === "edit" ? tt("update", "Update Loading") : tt("save", "Save Loading")}</button>}
              </div>
            </div>
          </div>
        )}

        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <section className={card} data-testid="sld-card-bill">
              <h3 className="mb-2 text-[11px] font-black uppercase text-slate-600">{tt("card_bill", "Branch & Bill Details")}</h3>
              <p className="text-xs font-bold text-blue-700 dark:text-blue-300">{order.mainBranch || "–"}</p><p className="mb-2 text-[11px] font-semibold text-blue-700/80">{order.cityBranch}</p>
              <Row k={tt("user_admin", "User admin")} v={order.byUser} /><Row k={tt("booking_date", "Booking date")} v={day(order.orderDate)} />
              <Row k={tt("status", "Status")} v={<span className={cn("rounded px-1.5 py-0.5 text-[10px] font-black", statusTone)}>{statusText}</span>} />
              <Row k={tt("contract_no", "Contract no.")} v={order.contractNo} /><Row k={tt("sales_booking_no", "Sales booking no.")} v={<span className="text-blue-700">{order.bookingNo}</span>} />
              <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800" data-testid="sld-notify">
                <div className="mb-1 text-[10px] font-black uppercase text-amber-700">▲ {tt("notify_party", "Notify party")}</div>
                {(bill?.notify ?? []).length === 0 && <p className="text-[11px] text-slate-500">{tt("no_notify", "No notify party added.")}</p>}
                {(bill?.notify ?? []).map((n) => (
                  <div key={n.companyId} className="mb-1 flex items-start justify-between gap-1 rounded bg-amber-50 px-1.5 py-1 text-[11px] dark:bg-amber-950/30">
                    <span><b>{n.companyName}</b><span className="block text-[10px] text-slate-500">{n.accountNo} · {n.accountName}{n.location ? ` · ${n.location}` : ""}</span></span>
                    {canLoad && <button type="button" aria-label={tt("remove", "Remove")} className="text-slate-400 hover:text-rose-600" onClick={() => void saveParties({ notify: (bill?.notify ?? []).filter((x) => x.companyId !== n.companyId) })}><X className="h-3.5 w-3.5" /></button>}
                  </div>
                ))}
                {canLoad && <button type="button" data-testid="sld-add-notify" className="mt-1 rounded-md border border-blue-200 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => setNotifyOpen(true)}>+ {tt("add_notify", "Add notify party")}</button>}
              </div>
            </section>
            <AccountCard title={tt("card_dr", "Purchase Account (DR)")} side={bill?.dr ?? null} fallback={order.purchaseDR} tt={tt} open={pin === "dr"} canEdit={canLoad}
              onToggle={() => setPin(pin === "dr" ? null : "dr")} onPick={async (id) => { setPin(null); await saveParties({ drCompanyId: id }); }}
              orderId={order.id} onCreated={async (c) => { setPin(null); await saveParties({ drCompanyId: c.id }); }} testId="sld-card-dr" />
            <AccountCard title={tt("card_cr", "Sales Account (CR)")} side={bill?.cr ?? null} fallback={order.salesCR} tt={tt} open={pin === "cr"} canEdit={canLoad}
              onToggle={() => setPin(pin === "cr" ? null : "cr")} onPick={async (id) => { setPin(null); await saveParties({ crCompanyId: id }); }}
              orderId={order.id} onCreated={async (c) => { setPin(null); await saveParties({ crCompanyId: c.id }); }} testId="sld-card-cr" />
            <section className={card} data-testid="sld-card-summary">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-[11px] font-black uppercase text-slate-600">{tt("card_summary", "Loading Summary Report")}</h3><span className={cn("rounded px-1.5 py-0.5 text-[10px] font-black", statusTone)}>{totals.percent}% {tt("loaded", "Loaded")}</span></div>
              <SumRow k={tt("total_contract_qty", "Total contract qty")} v={`${fmt(totals.contract)} ${unit}`} />
              <SumRow k={tt("contract_gross", "Contract gross weight")} v={`${fmt(contractGross)} KG`} />
              <SumRow k={tt("contract_net", "Contract net weight")} v={`${fmt(contractNet)} KG`} />
              {financials && order.finalCurrency && <SumRow k={tt("contract_amount", "Contract sales amt")} v={`${fmt(round(contractAmount, 2))} ${order.finalCurrency}`} />}
              <SumRow k={tt("previously_loaded", "Previously loaded ({n} entries)", { n: records.length })} v={<button type="button" className="font-black text-emerald-700 underline-offset-2 hover:underline" onClick={() => setEntriesOpen(true)}>{fmt(totals.loaded)} {unit} ↗</button>} tone="green" />
              <SumRow k={tt("current_loading", "Current loading")} v={`${fmt(draftQty)} ${unit}`} tone="green" />
              <SumRow k={tt("total_loaded", "Total loaded")} v={`${fmt(round(totals.loaded + (panel?.mode === "new" ? draftQty : 0)))} ${unit}`} tone="green" />
              <SumRow k={tt("remaining_to_load", "Remaining to load")} v={`${fmt(round(Math.max(0, totals.remaining - (panel?.mode === "new" ? draftQty : 0))))} ${unit}`} tone="red" />
              {fin && <div className="mt-2 border-t border-slate-200 pt-2 dark:border-slate-700" data-testid="sld-finance">
                <div className="mb-1 text-[10px] font-black uppercase text-slate-500">{tt("fin_title", "Bill payment position")}</div>
                {fin.originalCurrency && <SumRow k={tt("fin_purchase_value", "Bill value (purchase currency)")} v={<span dir="ltr">{money(fin.billOriginal)} {fin.originalCurrency}</span>} />}
                {fin.originalCurrency && fin.rate != null && <SumRow k={tt("fin_rate", "Exchange rate")} v={<span dir="ltr">{fin.operator} {fin.rate}</span>} />}
                <SumRow k={tt("fin_final_value", "Final bill value")} v={<span dir="ltr">{money(fin.billFinal)} {fin.finalCurrency}</span>} />
                <SumRow k={tt("fin_advance", "Advance paid")} v={<span dir="ltr">{money(fin.advance)} {fin.finalCurrency}</span>} tone="green" />
                <SumRow k={tt("fin_received", "Total received")} v={<span dir="ltr">{money(fin.received)} {fin.finalCurrency}</span>} tone="green" />
                <SumRow k={tt("fin_remaining", "Remaining to receive")} v={<span dir="ltr">{money(fin.remaining)} {fin.finalCurrency}</span>} tone="red" />
                {fin.originalCurrency && <SumRow k={tt("fin_remaining_purchase", "Remaining (purchase currency)")} v={<span dir="ltr">{money(loadingShare(fin, 1, 1)?.remainingOriginal ?? null)} {fin.originalCurrency}</span>} tone="red" />}
              </div>}
              <p className="mt-2 rounded border border-slate-200 p-1.5 text-[10px] text-slate-500 dark:border-slate-700">{tt("payment_note", "Payment is separate from loading. An outstanding balance stays in Accounts Receivable; it never blocks loading and is not part of Remaining to Load.")}</p>
            </section>
          </div>

          <section className={card} data-testid="sld-report">
            <h3 className="text-[11px] font-black uppercase text-slate-700">{tt("report_title", "Current Bill Loading Report")}</h3>
            <p className="mb-2 text-[10px] text-slate-500">{tt("report_sub", "Total, loaded and balance of this sales bill, with the latest loading and receiving details. Click the loaded quantity to see every entry.")}</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-[11px]">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800"><tr>{[tt("sr", "Sr#"), tt("goods", "Goods"), tt("total_contract", "Total (contract)"), tt("loaded", "Loaded"), tt("balance", "Balance"), tt("progress", "Progress"), tt("loading_cpd", "Loading country / port / date"), tt("received_cpd", "Received country / port / date"), tt("actions", "Actions")].map((h) => <th key={h} className="px-2 py-2 text-start font-black">{h}</th>)}</tr></thead>
              <tbody>{order.goods.map((g, i) => {
                const lineLoaded = round(records.reduce((s, r) => s + r.goods.filter((x) => x.line === g.line).reduce((a, x) => a + (Number(x.quantity) || 0), 0), 0));
                const bal = round(Math.max(0, g.quantity - lineLoaded));
                const pct = g.quantity > 0 ? Math.min(100, Math.round((lineLoaded / g.quantity) * 100)) : 0;
                return <tr key={g.line} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-2">{String(i + 1).padStart(2, "0")}</td>
                  <td className="px-2 py-2"><b>{g.goods}</b><div className="text-[10px] text-slate-500">{[g.brand, g.size].filter(Boolean).join(" / ")}</div></td>
                  <td className="px-2 py-2"><span className="rounded-full bg-slate-100 px-2 py-0.5 font-black dark:bg-slate-800">{fmt(g.quantity)}</span> {g.unit}</td>
                  <td className="px-2 py-2"><button type="button" className="rounded-full bg-emerald-100 px-2 py-0.5 font-black text-emerald-800" onClick={() => setEntriesOpen(true)}>{fmt(lineLoaded)} ↗</button> <span className="text-[10px] text-slate-500">{records.length} {tt("entries_l", "entries")}</span></td>
                  <td className="px-2 py-2"><span className="rounded-full bg-rose-100 px-2 py-0.5 font-black text-rose-800">{fmt(bal)}</span> {g.unit}</td>
                  <td className="px-2 py-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div><span className="text-[10px] text-slate-500">{pct}% {tt("loaded_l", "loaded")}</span></td>
                  <td className="px-2 py-2"><Place c={String(latest?.details.loadingCountry ?? order.loadingCountry)} p={String(latest?.details.loadingPort ?? order.loadingPort)} d={latest ? day(latest.loading_date) : ""} /></td>
                  <td className="px-2 py-2"><Place c={String(latest?.details.receivedCountry ?? order.receivedCountry)} p={String(latest?.details.receivedPort ?? order.receivedPort)} d={latest?.received_date ? day(latest.received_date) : ""} received /></td>
                  <td className="px-2 py-2"><RowMenu label={tt("actions", "Actions")} items={[
                    { label: tt("new_entry", "New Loading Entry"), icon: <Plus className="h-3.5 w-3.5" />, disabled: !canLoad || bal <= 1e-8, title: bal <= 1e-8 ? tt("fully_loaded", "Bill is fully loaded") : undefined, onSelect: () => startNewLoading() },
                    { label: tt("view_entries", "View entries"), icon: <Eye className="h-3.5 w-3.5" />, onSelect: () => setEntriesOpen(true) },
                  ]} /></td>
                </tr>;
              })}</tbody>
            </table></div>
          </section>

          <section className={card} data-testid="sld-history">
            <div className="mb-2 flex items-center justify-between gap-2"><div><h3 className="text-[11px] font-black uppercase text-slate-700">{tt("history_title", "Loading History")}</h3><p className="text-[10px] text-slate-500">{tt("history_sub", "All B/L and container loading records of this sales bill, with the balance after each entry.")}</p></div>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">{records.length} {tt("saved_loading", "saved loading")}</span></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-[11px]">
              <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800"><tr>{[tt("sr", "Sr#"), tt("loading_no", "Loading no."), tt("date", "Date"), tt("bl_number", "B/L number"), tt("container", "Container"), tt("load_qty", "Load qty"), tt("balance_after", "Balance after"), ...(fin ? [tt("fin_loading_money", "Value / Received / Remaining")] : []), tt("gross_net", "Gross / Net"), tt("vessel_l", "Vessel"), tt("ports_dates", "Ports / dates"), tt("done_by", "Done by"), tt("actions", "Actions")].map((h) => <th key={h} className="px-2 py-2 text-start font-black">{h}</th>)}</tr></thead>
              <tbody>
                {ledger.length === 0 && <tr><td colSpan={fin ? 13 : 12} className="p-6 text-center text-slate-500">{tt("no_history", "No loading saved yet.")}</td></tr>}
                {ledger.map((row, i) => {
                  const r = records.find((x) => x.id === row.id)!;
                  return <tr key={row.id} className={cn("border-t border-slate-100 dark:border-slate-800", panel?.recordId === row.id && "bg-amber-50 dark:bg-amber-950/30")}>
                    <td className="px-2 py-2">{String(i + 1).padStart(2, "0")}</td>
                    <td className="px-2 py-2"><button type="button" className="font-black text-blue-700 hover:underline" onClick={() => viewBill(r)}>{row.entryNo}</button>
                      {r.lane && <div data-testid="sld-transferred" className="mt-0.5 inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-black text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"><ArrowRightLeft className="h-3 w-3" />{destinationLabel(r.lane.transferDestination || PS_JOURNAL_HANDOFF, lang)}</div>}</td>
                    <td className="px-2 py-2">{row.date}</td>
                    <td className="px-2 py-2 font-bold text-blue-700">{String(r.details.bl ?? "") || "–"}</td>
                    <td className="px-2 py-2"><b>{r.container_number}</b><div className="text-[10px] text-slate-500">{r.container_type}{r.details.seal ? ` · ${r.details.seal}` : ""}</div></td>
                    <td className="px-2 py-2 font-black text-emerald-700">{fmt(row.quantity)} {unit}</td>
                    <td className="px-2 py-2 font-black text-rose-700">{fmt(row.balanceAfter)}</td>
                    {fin && (() => {
                      const share = loadingShare(fin, contract, row.quantity);
                      return <td className="px-2 py-2" dir="ltr" data-testid="sld-loading-money">
                        <div className="font-black">{money(share?.value ?? null)} {fin.finalCurrency} <span className="text-[10px] font-semibold text-slate-500">({share?.percent ?? 0}%)</span></div>
                        <div className="text-[10px] text-emerald-700">{tt("fin_adv_short", "Adv.")} {money(share?.advance ?? null)} · {tt("fin_rec_short", "Rec.")} {money(share?.received ?? null)}</div>
                        <div className="text-[10px] font-bold text-rose-700">{tt("fin_rem_short", "Rem.")} {money(share?.remaining ?? null)} {fin.finalCurrency}</div>
                        {fin.originalCurrency && <div className="text-[10px] text-slate-500">{money(share?.valueOriginal ?? null)} / {tt("fin_rem_short", "Rem.")} {money(share?.remainingOriginal ?? null)} {fin.originalCurrency}</div>}
                      </td>;
                    })()}
                    <td className="px-2 py-2" dir="ltr">{fmt(recW(r, "gross"))} / {fmt(recW(r, "net"))}</td>
                    <td className="px-2 py-2">{String(r.details.vessel ?? "") || "–"}</td>
                    <td className="px-2 py-2">{[r.details.loadingPort, r.details.receivedPort].filter(Boolean).join(" → ") || "–"}<div className="text-[10px] text-slate-500">{day(r.loading_date)}{r.received_date ? ` → ${day(r.received_date)}` : ""}</div></td>
                    <td className="px-2 py-2">{r.created_by_name || "–"}{r.details.updatedByName ? <div className="text-[10px] text-slate-500">{tt("updated_by", "Updated by")} {String(r.details.updatedByName)}</div> : null}</td>
                    <td className="px-2 py-2"><RowMenu label={tt("actions", "Actions")} items={[
                      { label: tt("view", "View"), icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => viewBill(r) },
                      { label: r.lane?.transferDestination ? tt("change_transfer", "Change transfer") : tt("transfer", "Transfer"), icon: <ArrowRightLeft className="h-3.5 w-3.5 text-indigo-600" />,
                        // A module routing (Expenses / Remaining / JC / PC) can be changed while nothing is recorded there; a hand-over to a branch / agent / user is changed in the journal.
                        disabled: !canLoad || Boolean(r.lane?.rerouteLocked) || Boolean(r.lane?.transferDestination && !isModuleDestination(r.lane.transferDestination)),
                        title: r.lane?.rerouteLocked ? tt("reroute_locked", "Already recorded in its destination — the transfer can no longer change") : r.lane?.transferDestination && !isModuleDestination(r.lane.transferDestination) ? tt("change_in_journal", "Handed over — change it in the P/S General Transfer Journal") : undefined,
                        onSelect: () => { setServerError(""); setTransferFor(r); } },
                      { label: tt("edit", "Edit"), icon: <Pencil className="h-3.5 w-3.5" />, disabled: !canManage || Boolean(r.lane), title: r.lane ? tt("transferred_lock", "Already transferred — edit and delete are closed") : !canManage ? tt("no_permission", "You do not have permission") : undefined, onSelect: () => startEdit(r) },
                      { label: tt("new_copy", "New loading (copy shipping)"), icon: <Copy className="h-3.5 w-3.5" />, disabled: !canLoad || totals.remaining <= 1e-8, onSelect: () => startNewLoading(r) },
                      { label: tt("delete", "Delete"), icon: <Trash2 className="h-3.5 w-3.5 text-rose-600" />, disabled: !canManage || Boolean(r.lane), danger: true, onSelect: () => setConfirmDelete(r) },
                      // Loading documents (owner 08-Dec-2026): this loading only, in the Invoice Templates layout
                      ...LOADING_DOCUMENTS.map((d) => ({ label: t(lang, d.labelKey as never), icon: <FileText className="h-3.5 w-3.5 text-indigo-600" />, title: t(lang, "ldoc.menu", "Loading Documents"),
                        onSelect: () => setDocReq({ source: "sales_order", docType: d.docType, billId: order.id, billNo: order.bookingNo, loading: salesLoadingOverride(r) }) })),
                    ]} /></td>
                  </tr>;
                })}
              </tbody>
            </table></div>
          </section>
        </div>
      </div>

      {entriesOpen && (
        <Modal title={tt("entries_title", "All loading entries · {no}", { no: order.bookingNo })} onClose={() => setEntriesOpen(false)} closeLabel={tt("close", "Close")} dir={dir}>
          <table className="w-full text-xs" data-testid="sld-entries"><thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800"><tr><th className="p-2 text-start">{tt("loading_no", "Loading no.")}</th><th className="p-2 text-start">{tt("date", "Date")}</th><th className="p-2 text-start">{tt("container", "Container")}</th><th className="p-2 text-end">{tt("quantity", "Quantity")}</th><th className="p-2 text-end">{tt("balance_after", "Balance after")}</th></tr></thead>
            <tbody><tr className="border-t font-black"><td className="p-2" colSpan={3}>{tt("contract", "Contract")}</td><td className="p-2 text-end">{fmt(contract)}</td><td className="p-2 text-end">{fmt(contract)}</td></tr>
              {ledger.map((l) => <tr key={l.id} className="border-t"><td className="p-2 font-bold text-blue-700">{l.entryNo}</td><td className="p-2">{l.date}</td><td className="p-2">{l.container}</td><td className="p-2 text-end text-rose-700">− {fmt(l.quantity)}</td><td className="p-2 text-end font-bold">{fmt(l.balanceAfter)}</td></tr>)}
              <tr className="border-t bg-slate-50 font-black dark:bg-slate-800"><td className="p-2" colSpan={3}>{tt("remaining_to_load", "Remaining to load")}</td><td /><td className="p-2 text-end">{fmt(totals.remaining)} {unit}</td></tr>
            </tbody></table>
        </Modal>
      )}
      {confirmDelete && (
        <Modal title={tt("delete_title", "Delete loading {no}?", { no: loadingNo(confirmDelete.entry_no) })} onClose={() => setConfirmDelete(null)} closeLabel={tt("close", "Close")} dir={dir}>
          <p className="text-sm">{tt("delete_body", "{qty} {unit} in container {c} will return to Remaining to Load. This cannot be undone.", { qty: fmt(recQty(confirmDelete)), unit, c: confirmDelete.container_number })}</p>
          {serverError && <p role="alert" className="mt-2 text-xs font-bold text-rose-700">{serverError}</p>}
          <div className="mt-4 flex justify-end gap-2"><button type="button" className={btn} onClick={() => setConfirmDelete(null)}>{tt("cancel", "Cancel")}</button>
            <button type="button" data-testid="sld-confirm-delete" disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50" onClick={() => void doDelete(confirmDelete)}><Trash2 className="h-3.5 w-3.5" />{tt("delete", "Delete")}</button></div>
        </Modal>
      )}
      <LoadingDocumentsDialog request={docReq} onClose={() => setDocReq(null)} />
      {transferFor && <TransferDialog record={transferFor} order={order} unit={unit} tt={tt} lang={lang} dir={dir} onClose={() => setTransferFor(null)}
        onDone={async (dest, link) => { setTransferFor(null); setDestinationLink(link); setNotice(tt("transfer_done", "Loading {no} transferred to {dest}", { no: loadingNo(transferFor.entry_no), dest: destinationLabel(dest, lang) })); await onChanged(); }} />}
      {notifyOpen && <NotifyPartyModal orderId={order.id} tt={tt} dir={dir} existing={bill?.notify ?? []} onClose={() => setNotifyOpen(false)}
        onAdd={async (n) => { const ok = await saveParties({ notify: [...(bill?.notify ?? []), n] }); if (ok) { setNotifyOpen(false); setNotice(tt("notify_added", "Notify party \"{name}\" added", { name: n.companyName })); } }} />}
    </div>
  );
}

type Tt = (key: string, fallback: string, values?: Record<string, string | number>) => string;

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-2 py-0.5 text-[11px]"><span className="text-slate-500">{k}</span><span className="text-end font-bold">{v || "–"}</span></div>;
}
function SumRow({ k, v, tone }: { k: string; v: React.ReactNode; tone?: "green" | "red" }) {
  return <div className={cn("mb-1 flex justify-between gap-2 rounded px-2 py-1 text-[11px] font-bold", tone === "green" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30" : tone === "red" ? "bg-rose-50 text-rose-800 dark:bg-rose-950/30" : "bg-slate-50 dark:bg-slate-800")}><span className="uppercase">{k}</span><span className="text-end">{v}</span></div>;
}
function Place({ c, p, d, received }: { c: string; p: string; d: string; received?: boolean }) {
  return <div className="flex gap-1"><MapPin className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", received ? "text-emerald-700" : "text-blue-700")} /><div><b>{c || "–"}</b><div>{p || "–"}</div>{d && <div className="text-[10px] text-slate-500">{d}</div>}</div></div>;
}

type MenuItem = { label: string; icon?: React.ReactNode; disabled?: boolean; title?: string; danger?: boolean; onSelect: () => void };
/**
 * Row 3-dot menu. It opens in a floating layer (portal, fixed position from the button), so the scrolling table box
 * can never clip it (owner 06-Dec-2026: the menu inside Load Details was cut off). It flips up near the bottom edge
 * and keeps inside the screen in LTR and RTL.
 */
export function RowMenu({ label: aria, items }: { label: string; items: MenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const WIDTH = 224;
  const open = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const rtl = document.documentElement.dir === "rtl" || btnRef.current?.closest("[dir='rtl']") != null;
    const height = items.length * 36 + 10;
    const left = Math.max(6, Math.min(window.innerWidth - WIDTH - 6, rtl ? r.left : r.right - WIDTH));
    const top = r.bottom + height + 6 < window.innerHeight ? r.bottom + 4 : Math.max(6, r.top - height - 4);
    setPos({ top, left });
  };
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => { if (!menuRef.current?.contains(e.target as Node) && !btnRef.current?.contains(e.target as Node)) setPos(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPos(null); };
    const gone = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", gone);
    window.addEventListener("scroll", gone, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); window.removeEventListener("resize", gone); window.removeEventListener("scroll", gone, true); };
  }, [pos]);
  return <>
    <button ref={btnRef} type="button" aria-label={aria} aria-haspopup="menu" aria-expanded={Boolean(pos)} className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900" onClick={() => (pos ? setPos(null) : open())}><MoreVertical className="h-3.5 w-3.5" /></button>
    {pos && typeof document !== "undefined" && createPortal(
      <div ref={menuRef} role="menu" style={{ position: "fixed", top: pos.top, left: pos.left, width: WIDTH }} className="z-[130] rounded-lg border border-slate-200 bg-white py-1 shadow-2xl dark:border-slate-700 dark:bg-slate-950">
        {items.map((it) => <button key={it.label} type="button" role="menuitem" disabled={it.disabled} title={it.title} onClick={() => { setPos(null); it.onSelect(); }}
          className={cn("flex w-full items-center gap-2 px-3 py-2 text-start text-xs font-bold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-slate-800", it.danger && "text-rose-700")}>{it.icon}{it.label}</button>)}
      </div>, document.body)}
  </>;
}

function Modal({ title, children, onClose, closeLabel, dir }: { title: string; children: React.ReactNode; onClose: () => void; closeLabel: string; dir: string }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, [onClose]);
  return <div dir={dir} className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/45 p-3" onMouseDown={(e) => { if (e.currentTarget === e.target) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[88vh] w-full max-w-lg overflow-auto rounded-xl bg-white p-4 shadow-2xl dark:bg-slate-950">
      <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2 dark:border-slate-800"><h2 className="text-sm font-black">{title}</h2><button type="button" aria-label={closeLabel} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={onClose}><X className="h-4 w-4" /></button></div>
      {children}
    </div>
  </div>;
}

function AccountCard({ title, side, fallback, tt, open, canEdit, onToggle, onPick, orderId, onCreated, testId }: {
  title: string; side: Side | null; fallback: string[]; tt: Tt; open: boolean; canEdit: boolean; onToggle: () => void;
  onPick: (companyId: string) => void | Promise<void>; orderId: string; onCreated: (c: CompanyLite) => void | Promise<void>; testId: string;
}) {
  const current = side?.companies.find((c) => c.id === side.companyId) ?? null;
  const [creating, setCreating] = useState(false);
  return <section className="relative rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900" data-testid={testId}>
    <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-600"><Ship className="h-3.5 w-3.5 text-emerald-600" />{title}</h3>
    <Row k={tt("account_code", "Account code")} v={side?.account.no || fallback[0]} />
    <Row k={tt("account_name", "Account name")} v={side ? <a className="text-blue-700 hover:underline" href={`/dashboard/accounts/view?accountId=${side.account.id}`}>{side.account.name} ↗</a> : fallback[1]} />
    <div className="flex items-center justify-between gap-2 py-0.5 text-[11px]"><span className="text-slate-500">{tt("company", "Company")}</span>
      <button type="button" data-testid={`${testId}-pin`} disabled={!side || !canEdit} onClick={onToggle} className="inline-flex max-w-[65%] items-center gap-1 truncate rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-bold text-blue-700 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/40">
        <MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{current?.name || tt("choose_company", "Choose company")}</span><ChevronDown className="h-3 w-3 shrink-0" /></button></div>
    <Row k={tt("companies_in_account", "Companies in account")} v={String(side?.companies.length ?? 0)} />
    <Row k={tt("branch", "Branch")} v={side?.account.branch} />
    {open && side && (
      <div role="menu" className="absolute end-2 top-24 z-30 w-72 rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-950">
        <div className="px-2 py-1 text-[10px] font-black uppercase text-slate-500">{tt("companies_of", "Companies of {name}", { name: side.account.name })}</div>
        {side.companies.map((c) => <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === side.companyId} onClick={() => void onPick(c.id)} className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-start text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
          <span className="mt-0.5 w-3.5">{c.id === side.companyId && <Check className="h-3.5 w-3.5 text-emerald-600" />}</span><span><b>{c.name}</b>{(c.city || c.country) && <span className="block text-[10px] text-slate-500">📍 {[c.city, c.country].filter(Boolean).join(", ")}</span>}</span></button>)}
        {side.companies.length === 0 && <p className="px-2 py-1 text-[11px] text-slate-500">{tt("no_companies", "No company under this account yet.")}</p>}
        <div className="my-1 border-t dark:border-slate-800" />
        {creating ? <NewCompanyForm orderId={orderId} accountId={side.account.id} tt={tt} onCancel={() => setCreating(false)} onCreated={async (c) => { setCreating(false); await onCreated(c); }} />
          : <button type="button" className="w-full rounded px-2 py-1.5 text-start text-xs font-bold text-emerald-700 hover:bg-emerald-50" onClick={() => setCreating(true)}>+ {tt("new_company", "New Company")}</button>}
        <a href={`/dashboard/accounts/view?accountId=${side.account.id}`} className="block rounded px-2 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50">↗ {tt("open_account", "Open account")}</a>
      </div>
    )}
  </section>;
}

function NewCompanyForm({ orderId, accountId, tt, onCancel, onCreated }: { orderId: string; accountId: string; tt: Tt; onCancel: () => void; onCreated: (c: CompanyLite) => void | Promise<void> }) {
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (name.trim().length < 2) { setError(tt("e_company_name", "Enter the company name")); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/erp/sales/loading/bill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, accountId, name: name.trim(), cityName: city.trim() || undefined }) });
      if (!res.ok) { setError((await errMessage(res)) || tt("e_company_create", "Could not create the company.")); return; }
      const company = (await res.json())?.data?.company as CompanyLite;
      await onCreated(company);
    } finally { setBusy(false); }
  };
  return <div className="grid gap-1.5 p-2" data-testid="sld-new-company">
    <input autoFocus className={input} placeholder={tt("company_name", "Company name") + " *"} value={name} onChange={(e) => setName(e.target.value)} />
    <input className={input} placeholder={tt("city", "City")} value={city} onChange={(e) => setCity(e.target.value)} />
    {error && <p className="text-[11px] font-bold text-rose-700">{error}</p>}
    <div className="flex justify-end gap-1.5"><button type="button" className={btn} onClick={onCancel}>{tt("cancel", "Cancel")}</button><button type="button" className={green} disabled={busy} onClick={() => void submit()}>{tt("create_select", "Create & select")}</button></div>
  </div>;
}

function NotifyPartyModal({ orderId, tt, dir, existing, onClose, onAdd }: { orderId: string; tt: Tt; dir: string; existing: NotifyParty[]; onClose: () => void; onAdd: (n: NotifyParty) => void | Promise<void> }) {
  type Acc = { id: string; no: string; name: string; companies: CompanyLite[] };
  const [query, setQuery] = useState("");
  const [accounts, setAccounts] = useState<Acc[]>([]);
  const [account, setAccount] = useState<Acc | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setAccounts([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/erp/sales/loading/bill?orderId=${encodeURIComponent(orderId)}&accountQuery=${encodeURIComponent(q)}&lang=${encodeURIComponent(document.documentElement.lang || "en")}`, { signal: ctrl.signal });
        if (res.ok) setAccounts((await res.json())?.data?.accounts ?? []);
      } catch { /* aborted */ }
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, orderId]);
  const taken = new Set(existing.map((e) => e.companyId));
  const add = async () => {
    const c = account?.companies.find((x) => x.id === companyId);
    if (!account || !c) { setError(tt("e_pick_company", "Choose the account and one of its companies")); return; }
    if (taken.has(c.id)) { setError(tt("e_notify_twice", "This company is already a notify party")); return; }
    await onAdd({ accountId: account.id, accountNo: account.no, accountName: account.name, companyId: c.id, companyName: c.name, location: [c.city, c.country].filter(Boolean).join(", ") });
  };
  return <Modal title={tt("add_notify", "Add notify party")} onClose={onClose} closeLabel={tt("close", "Close")} dir={dir}>
    <div className="grid gap-3 text-xs" data-testid="sld-notify-modal">
      <p className="text-slate-500">{tt("notify_help", "Choose the customer account first, then the company of that account.")}</p>
      <label className={label}>1. {tt("account_search", "Account (number or name)")}<input autoFocus className={input} value={query} onChange={(e) => { setQuery(e.target.value); setAccount(null); setCompanyId(""); }} /></label>
      {!account && accounts.map((a) => <button key={a.id} type="button" className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-start font-bold hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/30" onClick={() => { setAccount(a); setCompanyId(""); }}><span className="font-mono">{a.no}</span> · {a.name} <span className="text-[10px] font-semibold text-emerald-700">({a.companies.length} {tt("companies_l", "companies")})</span></button>)}
      {account && <div className="grid gap-1.5">
        <div className="text-[10px] font-black uppercase text-slate-500">2. {tt("company_of", "Company of {name}", { name: account.name })}</div>
        {account.companies.map((c) => <label key={c.id} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border px-2 py-1.5", companyId === c.id ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30" : "border-slate-200 dark:border-slate-700", taken.has(c.id) && "opacity-50")}>
          <input type="radio" name="notify-company" disabled={taken.has(c.id)} checked={companyId === c.id} onChange={() => setCompanyId(c.id)} /><span><b>{c.name}</b>{(c.city || c.country) && <span className="block text-[10px] text-slate-500">📍 {[c.city, c.country].filter(Boolean).join(", ")}</span>}</span></label>)}
        {creating ? <NewCompanyForm orderId={orderId} accountId={account.id} tt={tt} onCancel={() => setCreating(false)} onCreated={(c) => { setCreating(false); setAccount({ ...account, companies: [...account.companies, c] }); setCompanyId(c.id); }} />
          : <button type="button" className="text-start text-xs font-bold text-emerald-700" onClick={() => setCreating(true)}>+ {tt("new_company_under", "New company under this account")}</button>}
      </div>}
      {error && <p role="alert" className="font-bold text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{tt("cancel", "Cancel")}</button><button type="button" data-testid="sld-notify-add" className={green} disabled={!account || !companyId} onClick={() => void add()}>{tt("add_notify", "Add notify party")}</button></div>
    </div>
  </Modal>;
}


/** Destination names: the P/S Transit Lane's own five-language labels (namespace plane.*). */
export function destinationLabel(dest: string, lang: string) {
  const L = (k: string, fb: string) => t(lang, `plane.${k}` as never, fb);
  switch (dest) {
    case "general_purchase_expenses": return L("dest_expenses_p", "General Purchase Expenses");
    case "general_sales_expenses": return L("dest_expenses_s", "General Sales Expenses");
    case "remaining_payment": return L("dest_payment", "Remaining Payment");
    case "jc_journal_voucher": return L("dest_jc", "JC (Journal Clearing / Voucher)");
    case "pc_petty_cash": return L("dest_pc", "PC (Petty Cash / Payment Certificate)");
    case "own_branch": return L("tt_own_branch", "Own branch");
    case "other_branch": return L("tt_other_branch", "Another country or city branch");
    case "internal_agent": return L("tt_internal_agent", "Internal clearing agent");
    case "external_agent": return L("tt_external_agent", "External clearing agent / logistics partner");
    case "other_user": return L("tt_other_user", "Another authorised user");
    case "self_managed": return L("tt_self", "Self-managed clearance");
    case PS_JOURNAL_HANDOFF: return L("dest_ps_journal", "P/S General Transfer Journal");
    default: return dest;
  }
}

type Opt = { id: string; name: string };
/**
 * Transfer ONE loading onward (owner 06-Dec-2026): the same destinations as the P/S Transit Lane. Only this loading's
 * quantity moves (10 containers, 2 loaded → 2 go on; Remaining pays and invoices 2). The server re-checks everything.
 */
function TransferDialog({ record, order, unit, tt, lang, dir, onClose, onDone }: {
  record: LoadingRecord; order: Order; unit: string; tt: Tt; lang: string; dir: string; onClose: () => void; onDone: (dest: string, link: string | null) => void | Promise<void>;
}) {
  const P = (k: string, fb: string) => t(lang, `plane.${k}` as never, fb);
  // Default: the P/S General Transfer Journal — the onward transfer (Expenses, Remaining …) is then made from the journal.
  const [type, setType] = useState<TransferType | typeof PS_JOURNAL_HANDOFF>(PS_JOURNAL_HANDOFF);
  const current = record.lane?.transferDestination ?? null;
  const [countryId, setCountryId] = useState(""); const [countryBranchId, setCountryBranchId] = useState(""); const [cityBranchId, setCityBranchId] = useState("");
  const [agentId, setAgentId] = useState(""); const [agentName, setAgentName] = useState(""); const [userId, setUserId] = useState("");
  const [expectedLocation, setExpectedLocation] = useState(String(record.details.receivedPort ?? "")); const [responsibility, setResponsibility] = useState("custody"); const [note, setNote] = useState("");
  const [countries, setCountries] = useState<Opt[]>([]); const [mains, setMains] = useState<Opt[]>([]); const [cities, setCities] = useState<Opt[]>([]);
  const [agents, setAgents] = useState<Opt[]>([]); const [users, setUsers] = useState<Opt[]>([]);
  const [problems, setProblems] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const get = async (url: string, key: string) => { try { const j = await (await fetch(url)).json(); const rows = (j?.data?.[key] ?? j?.[key] ?? []) as Array<Record<string, unknown>>; return rows.map((r) => ({ id: String(r.id), name: String(r.name ?? r.full_name ?? r.agent_name ?? r.city_name ?? r.id) })); } catch { return []; } };
  useEffect(() => { if (type === "other_branch") void get("/api/branch-management/countries", "countries").then(setCountries); }, [type]);
  useEffect(() => { setMains([]); setCountryBranchId(""); if (countryId) void get(`/api/branch-management/country-branches?countryId=${countryId}`, "countryBranches").then(setMains); }, [countryId]);
  useEffect(() => { setCities([]); setCityBranchId(""); if (countryBranchId) void get(`/api/branch-management/city-branches?countryBranchId=${countryBranchId}`, "cityBranches").then(setCities); }, [countryBranchId]);
  useEffect(() => {
    if (type === "internal_agent" || type === "external_agent") void get("/api/erp/clearing-agents?limit=200", "clearingAgents").then(setAgents);
    if (type === "other_user") void get("/api/erp/users/eligible-assignees", "users").then(setUsers);
  }, [type]);
  const toJournal = type === PS_JOURNAL_HANDOFF;
  const isMod = toJournal || isModuleDestination(type);
  const req: TransferRequest = {
    type: type as TransferType, countryId: countryId || null,
    countryBranchId: type === "own_branch" ? (order.mainBranchId || null) : countryBranchId || null,
    cityBranchId: type === "own_branch" ? (order.cityBranchId || null) : cityBranchId || null,
    agentId: agentId || null, agentName: agentName || null, userId: userId || null,
    expectedLocation: expectedLocation || null, responsibility: responsibility || "custody", note: note || null,
  };
  const qty = record.goods.reduce((s2, g) => s2 + (Number(g.quantity) || 0), 0);
  const submit = async () => {
    const p = toJournal ? [] : transferProblems(req);
    setProblems(p);
    if (p.length) return;
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/erp/sales/loading/${record.id}/transfer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transfer: req }) });
      if (!res.ok) { setError((await errMessage(res)) || tt("e_transfer", "Could not transfer the loading.")); return; }
      const data = (await res.json())?.data;
      await onDone(type, data?.destinationRoute ?? null);
    } finally { setBusy(false); }
  };
  const bad = (k: string) => problems.includes(k) ? "!border-rose-400" : "";
  // The journal first; the loading's current destination is not offered again.
  const destinations = [...(record.lane && !current ? [] : [PS_JOURNAL_HANDOFF]), ...PS_TRANSFER_DESTINATIONS.filter((d) => d !== "general_purchase_expenses" && d !== current)];
  return <Modal title={tt("transfer_title", "Transfer loading {no}", { no: loadingNo(record.entry_no) })} onClose={onClose} closeLabel={tt("close", "Close")} dir={dir}>
    <div className="grid gap-3 text-xs" data-testid="sld-transfer-modal">
      <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 dark:border-indigo-900 dark:bg-indigo-950/30">
        <div className="font-black">{order.bookingNo} · {record.container_number} · <span dir="ltr">{fmt(qty)} {unit}</span></div>
        {current && <p className="mt-1 text-[11px] font-bold text-amber-700">{tt("transfer_current", "Now at: {dest}. Nothing has been recorded there yet, so it can be changed.", { dest: destinationLabel(current, lang) })}</p>}
        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{tt("transfer_help", "Only this loading's quantity moves on. In Remaining Payment the payment and invoice are made for this quantity only.")}</p>
      </div>
      <label className={label}>{P("confirm_destination_select", "Select Applicable Destination")}
        <select data-testid="sld-transfer-type" className={cn(input, bad("type"))} value={type} onChange={(e) => { setType(e.target.value as TransferType | typeof PS_JOURNAL_HANDOFF); setProblems([]); }}>
          {destinations.map((d) => <option key={d} value={d}>{destinationLabel(d, lang)}</option>)}
        </select>
      </label>
      {toJournal && <p className="text-[11px] font-semibold text-indigo-700" data-testid="sld-journal-note">{tt("journal_note", "The loading goes to the P/S General Transfer Journal with no destination yet. From the journal you then transfer it to Sales Expenses, Remaining Payment or a branch.")}</p>}
      {type === "own_branch" && <p className="text-[11px] font-semibold text-slate-600">{tt("own_branch_note", "The bill's own branch keeps it: {branch}", { branch: [order.mainBranch, order.cityBranch].filter(Boolean).join(" / ") || "–" })}</p>}
      {type === "other_branch" && <div className="grid gap-2 sm:grid-cols-3">
        <label className={label}>{P("country", "Country")}<select className={cn(input, bad("country"))} value={countryId} onChange={(e) => setCountryId(e.target.value)}><option value="">{P("select", "Select")}</option>{countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className={label}>{P("main_branch", "Main branch")}<select className={cn(input, bad("branch"))} value={countryBranchId} onChange={(e) => setCountryBranchId(e.target.value)}><option value="">{P("select", "Select")}</option>{mains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className={label}>{P("city_branch", "City branch")}<select className={input} value={cityBranchId} onChange={(e) => setCityBranchId(e.target.value)}><option value="">{P("select", "Select")}</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>}
      {(type === "internal_agent" || type === "external_agent") && <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>{P("agent", "Agent")}<select className={cn(input, bad("agent"))} value={agentId} onChange={(e) => setAgentId(e.target.value)}><option value="">{P("select", "Select")}</option>{agents.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {type === "external_agent" && <label className={label}>{P("agent_name", "Or type the partner's name")}<input className={cn(input, bad("agent"))} value={agentName} onChange={(e) => setAgentName(e.target.value)} /></label>}
      </div>}
      {type === "other_user" && <label className={label}>{P("user", "User")}<select className={cn(input, bad("user"))} value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">{P("select", "Select")}</option>{users.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {!isMod && <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>{P("responsibility", "Responsibility")}<select className={cn(input, bad("responsibility"))} value={responsibility} onChange={(e) => setResponsibility(e.target.value)}>
          {RESPONSIBILITIES.map((r) => <option key={r} value={r}>{r === "custody" ? P("resp_custody", "Custody of the load") : r === "transport" ? P("resp_transport", "Transport") : r === "customs_clearance" ? P("resp_customs", "Customs clearance") : P("resp_full", "Full handling")}</option>)}
        </select></label>
        {type !== "self_managed" && <label className={label}>{P("expected_location", "Expected location")}<input className={cn(input, bad("expectedLocation"))} value={expectedLocation} onChange={(e) => setExpectedLocation(e.target.value)} /></label>}
      </div>}
      <label className={label}>{P("note", "Note")}<input className={input} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {(problems.length > 0 || error) && <p role="alert" data-testid="sld-transfer-errors" className="rounded-lg border border-rose-300 bg-rose-50 p-2 font-bold text-rose-800">{problems.length ? tt("e_transfer_fields", "Complete the highlighted fields") : error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{tt("cancel", "Cancel")}</button>
        <button type="button" data-testid="sld-transfer-confirm" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50" disabled={busy} onClick={() => void submit()}><ArrowRightLeft className="h-3.5 w-3.5" />{tt("confirm_transfer", "Confirm Transfer")}</button></div>
    </div>
  </Modal>;
}
