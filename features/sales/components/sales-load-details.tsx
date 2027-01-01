"use client";

/**
 * Sales Loading — one bill (Load Details). Owner 26 Dec 11:58: the SAME one-bill design as Purchase Loading Booking ("PD",
 * shared components in features/purchases/components/purchase-loading-bill-detail.tsx with side="sale"): one top bar, 3 cards
 * (Branch & bill details + notify party · Accounts DR/CR with the bill companies · Loading summary), the Current Bill Loading
 * Report with AMOUNT (WHOLE BILL), the Loading History one row per loading entry (+ container table, ⋮ per container / entry)
 * and the Loading advice / Container loading slip prints. The 2-step New / Edit Loading form stays in the LEFT panel.
 * Every handler, API call and formula is unchanged (View = A4 Bill of Loading, Edit, New loading copying the shipping, Transfer,
 * Delete, loading documents). Every saved loading reduces Remaining to Load. Loading never posts to the ledger.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRightLeft, Building2, Check, ChevronDown, Copy, Eye, FileText, MapPin, MoreVertical, Package, Pencil, Plus, Printer, Trash2, Truck, Users, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { cn } from "@/lib/utils";
import { BookingRouteFields, type RouteLeg } from "@/features/location-master/components/booking-route-fields";
import { LoadingPartyLinksFields, type BookingSide } from "@/features/purchases/components/loading-party-pickers";
import { OptionMasterSelect } from "@/components/ui/option-master-select";
import { CARRIER_LABEL, carrierKeyOf, carrierNameOf } from "@/lib/loading/carrier-name";
import { ShippingLinePicker } from "@/features/shipping/components/shipping-line-picker";
import type { LoadingOrder, LoadingRecord } from "@/lib/sales/loading-workflow";
import {
  MAX_ENTRY_COUNT, SALES_CONTAINER_SIZES, SALES_TRANSPORT_MODES, billLedger, billTotals, containerPayload, copyShipping, draftFromRecord,
  emptyContainer, emptyStep1, goodsWeight, isSea, loadingNo, remainingByLine, round, suggestNet, validateContainers, validateStep1,
  type LoadContainerDraft, type LoadIssue, type LoadStep1, type SalesTransportMode,
} from "@/lib/sales/load-details-model";
import { openBillOfLoading } from "@/lib/reports/open-bill-of-loading";
import { LoadingDocumentsDialog, LoadingDocumentsMenuItems, type LoadingDocRequest } from "@/components/invoices/loading-documents";
import { combineLoadingOverrides, LOADING_DOCUMENTS, salesLoadingOverride } from "@/lib/reports/trade-documents/loading-documents";
import { PS_JOURNAL_HANDOFF, PS_TRANSFER_DESTINATIONS, RESPONSIBILITIES, isModuleDestination, transferProblems, type TransferRequest, type TransferType } from "@/lib/purchases/lane-rules";
import type { LoadingFinance } from "@/lib/sales/loading-finance";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { scopeLevel } from "@/components/layout/top-bar-tools";
import { LsTopBar, lsBtn } from "@/features/purchases/components/loading-statement-chrome";
import { PdAccountsCard, PdBillReport, PdBranchCard, PdCards, PdHistory, PdRoleChip, PdSummaryCard, type PdBillLine, type PdEntry, type PdGoods } from "@/features/purchases/components/purchase-loading-bill-detail";
import { LoadingPapers, type LoadingPapersRequest } from "@/components/bill-check/loading-papers";
import { LoadingAdvicePrintViewer, type LoadingPrintRequest } from "@/features/purchases/components/loading-advice-print-viewer";
import { groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import { saleDetailMoney, saleEntryKey, saleShareAmounts } from "@/lib/sales/loading-bill-detail";

type Order = LoadingOrder & { readiness?: string; canLoad?: boolean; finance?: LoadingFinance | null };
const money = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
type CompanyLite = { id: string; name: string; country: string; city: string };
type Side = { account: { id: string; no: string; name: string; branch: string }; companies: CompanyLite[]; companyId: string | null };
type NotifyParty = { accountId: string; accountNo: string; accountName: string; companyId: string; companyName: string; location: string };
type BillParties = { dr: Side | null; cr: Side | null; notify: NotifyParty[]; branchCompany: { name: string; address?: string; phone?: string; email?: string; trn?: string } | null };
type Panel = { mode: "new" | "edit"; recordId?: string; step: 1 | 2; step1: LoadStep1; containers: LoadContainerDraft[]; showErrors: boolean };

/** the bill's own account with its companies, offered before any search */
const sideOf = (x: Side | null | undefined): BookingSide => (x ? { account: x.account, companies: x.companies, defaultCompanyId: x.companyId } : null);
const RTL = new Set(["ur", "ar", "fa", "ps"]);
const DASH = "—";
/** yyyy-mm-dd → dd/mm/yyyy (display only) */
const dmy = (d?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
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
  // the waiting timers end with the screen, so nothing is set on a screen that is already closed
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const focusPanel = () => timers.current.push(setTimeout(() => {
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlight(true); timers.current.push(setTimeout(() => setHighlight(false), 1600));
  }, 30));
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
  const by = carrierKeyOf(panel?.step1.transportMode);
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
      vessel: carrierNameOf(r.details.transportMode, r.details, String(r.details.vessel ?? "")), ...(carrierKeyOf(r.details.transportMode) === "vessel" ? {} : { vesselLabel: t(lang, ...CARRIER_LABEL[carrierKeyOf(r.details.transportMode)]) }), voyage: String(r.details.voyage ?? ""), shippingLine: String(r.details.shippingLine ?? ""),
      loadingCountry: String(r.details.loadingCountry ?? ""), loadingPort: String(r.details.loadingPort ?? ""), loadingDate: day(r.loading_date),
      receivedCountry: String(r.details.receivedCountry ?? ""), receivedPort: String(r.details.receivedPort ?? ""), receivedDate: r.received_date ? day(r.received_date) : "",
      shipper: r.details.shipper ? { name: String(r.details.shipper) } : dr ? { name: dr.name, location: loc(dr) } : bill?.dr ? { name: bill.dr.account.name } : null,
      consignee: r.details.consignee ? { name: String(r.details.consignee) } : cr ? { name: cr.name, location: loc(cr) } : bill?.cr ? { name: bill.cr.account.name } : null,
      notify: r.details.notifyParty ? [{ name: String(r.details.notifyParty), location: "" }] : (bill?.notify ?? []).map((n) => ({ name: n.companyName, location: n.location })),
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

  /* ---------- one-bill design (owner 26 Dec 11:58: same as Purchase Loading Booking "PD") — display only ---------- */
  const erpScope = useErpScope();
  // Branch user: Edit / Delete hidden once a loading is posted onward (transferred); Super / Country Admin keep the existing items.
  const branchUser = !erpScope.loading && !erpScope.error && erpScope.mode !== "unknown" && scopeLevel(erpScope) === "branch";
  const saleMoney = useMemo(() => saleDetailMoney(fin, contract), [fin, contract]);
  const [pdPrint, setPdPrint] = useState<LoadingPrintRequest | null>(null);
  const [papers, setPapers] = useState<{ request: LoadingPapersRequest; list: LoadingRecord[] } | null>(null);
  const lineOf = (n: number) => order.goods.find((g) => g.line === n);
  const billLines: PdBillLine[] = order.goods.map((g) => {
    const got = records.flatMap((r) => r.goods.filter((x) => x.line === g.line));
    const q = round(got.reduce((s, x) => s + (Number(x.quantity) || 0), 0));
    const gr = round(got.reduce((s, x) => s + (Number(x.gross) || 0), 0));
    const nt = round(got.reduce((s, x) => s + (Number(x.net) || 0), 0));
    return {
      goodsName: g.goods, size: g.size, brand: g.brand, hsCode: g.hs, origin: "", unit: g.unit || unit,
      total: { qty: g.quantity, gross: g.gross, net: g.net },
      loaded: { qty: q, gross: gr, net: nt },
      balance: { qty: round(Math.max(0, g.quantity - q)), gross: round(Math.max(0, g.gross - gr)), net: round(Math.max(0, g.net - nt)) },
    };
  });
  const goodsOf = (r: LoadingRecord): PdGoods[] => (r.goods.length ? r.goods : [{ line: -1, quantity: 0, gross: 0, net: 0 }]).map((x) => {
    const l = lineOf(x.line);
    return { name: x.goods || l?.goods || "", sizeBrand: [x.size || l?.size, x.brand || l?.brand].filter(Boolean).join(" · "), hs: x.hs || l?.hs || "", origin: "" };
  });
  const distinctGoods = (list: PdGoods[]) => { const m = new Map<string, PdGoods>(); list.forEach((g) => { const k = `${g.name}|${g.sizeBrand}|${g.hs}`; if (!m.has(k)) m.set(k, g); }); return Array.from(m.values()); };
  const str = (v: unknown) => String(v ?? "").trim();
  const shipperName = () => companyOf(bill?.dr)?.name || bill?.dr?.account.name || order.shipper || order.purchaseDR[1] || "";
  const printRequest = (kind: "loading" | "container", list: LoadingRecord[]): LoadingPrintRequest => {
    const r0 = list[0];
    const d = r0.details || {};
    const qty = list.reduce((s, r) => s + recQty(r), 0);
    const a = saleShareAmounts(saleMoney, qty);
    const dr = companyOf(bill?.dr), cr = companyOf(bill?.cr);
    const loc = (c: CompanyLite | null) => (c ? [c.city, c.country].filter(Boolean).join(", ") : "");
    const notify = bill?.notify ?? [];
    return {
      kind, side: "sale",
      countryId: order.countryId || null,
      branchLine: [order.cityBranch, order.mainBranch].filter(Boolean).join(" · "),
      serial: list.map((r) => loadingNo(r.entry_no)).join(", "),
      billNo: order.bookingNo,
      bl: str(d.bl),
      parties: {
        shipper: str(d.shipper) ? { name: str(d.shipper), address: "" } : { name: dr?.name || bill?.dr?.account.name || order.shipper || "", address: loc(dr) },
        consignee: str(d.consignee) ? { name: str(d.consignee), address: "" } : { name: cr?.name || bill?.cr?.account.name || order.customer || "", address: loc(cr) },
        notify: str(d.notifyParty) ? { name: str(d.notifyParty), address: "" } : { name: notify.map((n) => n.companyName).join(", ") || order.notify || "", address: notify.map((n) => n.location).filter(Boolean).join(", ") },
        deliveryAgent: "",
      },
      places: { receipt: "", loadingPort: str(d.loadingPort), loadingCountry: str(d.loadingCountry), dischargePort: str(d.receivedPort), dischargeCountry: str(d.receivedCountry), delivery: "" },
      vessel: carrierNameOf(d.transportMode, d, str(d.vessel)), ...(carrierKeyOf(d.transportMode) === "vessel" ? {} : { vesselLabel: t(lang, ...CARRIER_LABEL[carrierKeyOf(d.transportMode)]) }), voyage: str(d.voyage), loadingDate: day(r0.loading_date) === "–" ? "" : day(r0.loading_date), expectedArrival: str(d.expectedArrival),
      unit,
      containers: list.map((r) => ({
        no: r.container_number, size: r.container_type, seal: str(r.details?.seal),
        lines: goodsOf(r).map((g) => ({ goods: [g.name, g.sizeBrand].filter(Boolean).join(" · "), hs: g.hs, origin: g.origin })),
        qty: recQty(r), gross: recW(r, "gross"), net: recW(r, "net"),
      })),
      amounts: { purchase: a.purchase, final: a.final, paid: a.paid, remaining: a.remaining },
      currency: saleMoney.purchaseCurrency, finalCurrency: saleMoney.finalCurrency, rateLabel: saleMoney.rateLabel,
      remarks: list.map((r) => str(r.details?.remarks) || str(r.details?.transportRemarks)).filter(Boolean).join(" · "),
      issue: [order.cityBranch || order.country, new Date().toLocaleDateString("en-GB")].filter(Boolean).join(" · "),
    };
  };
  /** Print opens the paper window for these records; the loading slip and documents are inside it. */
  const openPapers = (kind: "loading" | "container", list: LoadingRecord[]) => { setPdPrint(printRequest(kind, list)); setPapers({ request: { kind: "sales_booking", billId: order.id, ids: list.map((r) => r.id) }, list }); };
  /** The container's existing items (unchanged handlers), plus Print this container on top. */
  const containerItems = (r: LoadingRecord) => {
    const locked = branchUser && Boolean(r.lane);
    return [
      { label: t(lang, "pd.print_container", "Print this container"), icon: <Printer className="h-3.5 w-3.5 text-blue-700" />, onSelect: () => openPapers("container", [r]) },
      { label: tt("view", "View"), icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => viewBill(r) },
      { label: r.lane?.transferDestination ? tt("change_transfer", "Change transfer") : tt("transfer", "Transfer"), icon: <ArrowRightLeft className="h-3.5 w-3.5 text-indigo-600" />,
        // A module routing (Expenses / Remaining / JC / PC) can be changed while nothing is recorded there; a hand-over to a branch / agent / user is changed in the journal.
        disabled: !canLoad || Boolean(r.lane?.rerouteLocked) || Boolean(r.lane?.transferDestination && !isModuleDestination(r.lane.transferDestination)),
        title: r.lane?.rerouteLocked ? tt("reroute_locked", "Already recorded in its destination — the transfer can no longer change") : r.lane?.transferDestination && !isModuleDestination(r.lane.transferDestination) ? tt("change_in_journal", "Handed over — change it in the P/S General Transfer Journal") : undefined,
        onSelect: () => { setServerError(""); setTransferFor(r); } },
      ...(locked ? [{ label: t(lang, "pd.posted_locked", "Posted — only Super Admin / Country Admin can edit"), disabled: true, onSelect: () => {} }] : [
        { label: tt("edit", "Edit"), icon: <Pencil className="h-3.5 w-3.5" />, disabled: !canManage || Boolean(r.lane), title: r.lane ? tt("transferred_lock", "Already transferred — edit and delete are closed") : !canManage ? tt("no_permission", "You do not have permission") : undefined, onSelect: () => startEdit(r) },
      ]),
      { label: tt("new_copy", "New loading (copy shipping)"), icon: <Copy className="h-3.5 w-3.5" />, disabled: !canLoad || totals.remaining <= 1e-8, onSelect: () => startNewLoading(r) },
      ...(locked ? [] : [{ label: tt("delete", "Delete"), icon: <Trash2 className="h-3.5 w-3.5 text-rose-600" />, disabled: !canManage || Boolean(r.lane), danger: true, onSelect: () => setConfirmDelete(r) }]),
      // Loading documents (owner 08-Dec-2026): this loading only, in the Invoice Templates layout
      ...LOADING_DOCUMENTS.map((d) => ({ label: t(lang, d.labelKey as never), icon: <FileText className="h-3.5 w-3.5 text-indigo-600" />, title: t(lang, "ldoc.menu", "Loading Documents"),
        onSelect: () => setDocReq({ source: "sales_order", docType: d.docType, billId: order.id, billNo: order.bookingNo, loading: salesLoadingOverride(r) }) })),
    ];
  };
  const ordered = [...records].sort((a, b) => (a.loading_date < b.loading_date ? -1 : a.loading_date > b.loading_date ? 1 : (Number(a.entry_no) || 0) - (Number(b.entry_no) || 0)));
  const entries: PdEntry[] = groupLoadingEntries(ordered as Array<LoadingRecord & Record<string, any>>, saleEntryKey).map(({ key, rows }) => {
    const r0 = rows[0];
    const d = r0.details || {};
    const qty = rows.reduce((s, r) => s + recQty(r), 0);
    const nos = rows.map((r) => loadingNo(r.entry_no));
    const received = rows.map((r) => r.received_date).filter(Boolean).sort().at(-1);
    const containerGoods = rows.map(goodsOf);
    const lanes = rows.filter((r) => r.lane);
    return {
      key,
      testId: `sld-entry-${nos[0]}`,
      serial: nos.length > 1 ? `${nos[0]} – ${nos[nos.length - 1]}` : nos[0],
      date: day(r0.loading_date) === "–" ? "" : day(r0.loading_date),
      shipper: str(d.shipper) || shipperName(),
      exporter: str(d.shipper) || shipperName(),
      importer: str(d.consignee) || companyOf(bill?.cr)?.name || bill?.cr?.account.name || "",
      notify: str(d.notifyParty),
      goods: distinctGoods(containerGoods.flat()),
      bl: str(d.bl), blDate: str(d.blDate), vessel: carrierNameOf(d.transportMode, d, str(d.vessel)),
      qty, gross: rows.reduce((s, r) => s + recW(r, "gross"), 0), net: rows.reduce((s, r) => s + recW(r, "net"), 0),
      amounts: saleShareAmounts(saleMoney, qty),
      loadCountry: str(d.loadingCountry), loadPort: str(d.loadingPort), loadDate: day(r0.loading_date) === "–" ? "" : day(r0.loading_date),
      recCountry: str(d.receivedCountry), recPort: str(d.receivedPort), recDate: received ? day(received) : "",
      containers: rows.map((r, k) => ({
        id: r.id, no: r.container_number, size: r.container_type, seal: str(r.details?.seal), goods: containerGoods[k],
        qty: recQty(r), gross: recW(r, "gross"), net: recW(r, "net"), amounts: saleShareAmounts(saleMoney, recQty(r)),
        menu: <RowMenu label={tt("actions", "Actions")} items={containerItems(r)} />,
      })),
      lane: (
        <div className="flex flex-col items-start gap-1">
          {lanes.length ? Array.from(new Set(lanes.map((r) => r.lane!.transferDestination || PS_JOURNAL_HANDOFF))).map((dest) => (
            <span key={dest} data-testid="sld-transferred" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-extrabold text-indigo-700"><ArrowRightLeft className="h-3 w-3" />{destinationLabel(dest, lang)}</span>
          )) : <span className="whitespace-nowrap rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-extrabold text-slate-600">{t(lang, "plr.not_in_lane", "Not in lane")}</span>}
        </div>
      ),
      location: <span className="break-words">{Array.from(new Set(rows.map((r) => str(r.details?.loadingPort)).filter(Boolean))).join(", ") || DASH}</span>,
      next: <span className="break-words">{lanes.length === rows.length ? DASH : tt("transfer", "Transfer")}</span>,
      actions: <RowMenu label={tt("actions", "Actions")} items={[
        { label: `${t(lang, "pd.print_loading", "Print this loading")} (${rows.length} ${t(lang, "lsx.containers", "containers")})`, icon: <Printer className="h-3.5 w-3.5 text-blue-700" />, onSelect: () => openPapers("loading", rows) },
        ...(rows.length === 1 ? containerItems(r0).slice(1) : [{ label: t(lang, "pd.container_menu_hint", "Edit, delete and documents of each container: ⋮ on its row (press +)."), disabled: true, onSelect: () => {} }]),
      ]} />,
    };
  });

  const statusTone = totals.status === "loaded" ? "bg-emerald-100 text-emerald-800" : totals.status === "partial" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700";
  const statusText = totals.status === "loaded" ? tt("st_loaded", "Loaded") : totals.status === "partial" ? `${tt("st_partial", "Partial")} ${totals.percent}%` : tt("st_pending", "Pending");
  const issues = panel?.showErrors ? (panel.step === 1 ? step1Issues : [...step1Issues, ...step2Issues]) : [];

  return (
    <div dir={dir} className="space-y-4" data-testid="sales-load-details">
      <LsTopBar
        lang={lang}
        testId="sld-top"
        icon={<Truck />}
        title={<span className="break-words">{t(lang, "nav.sales_loading", "Sales Loading")}{order.bookingNo ? <> · <span dir="ltr">{order.bookingNo}</span></> : null}</span>}
        role={<PdRoleChip lang={lang} scope={erpScope} />}
        onBack={onBack}
        onClose={onBack}
        actions={[{ key: "entries", label: tt("view_entries", "View entries"), icon: <Eye className="h-3.5 w-3.5 text-blue-600" />, onClick: () => setEntriesOpen(true) }]}
      >
        <button type="button" data-testid="sld-new" className={cn(lsBtn, "disabled:cursor-not-allowed")} disabled={!canLoad || totals.remaining <= 1e-8} title={totals.remaining <= 1e-8 ? tt("fully_loaded", "Bill is fully loaded") : undefined} onClick={() => startNewLoading()}>
          <Plus className="h-3.5 w-3.5" />{tt("new_loading", "New Loading")}
        </button>
      </LsTopBar>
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
                <BookingRouteFields side="loading" shippingMode={panel.step1.loadingMode || panel.step1.transportMode} onModeChange={(mode) => setStep1({ loadingMode: mode, transportMode: mode })} testId="sld-loading"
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
                  <div className="mb-2 flex items-center justify-between text-[10px] font-black uppercase text-slate-600"><span>● {tt("transportation", "Transportation")}</span><span className="text-blue-700">{tt(`mode_${panel.step1.transportMode.split(" ")[1]?.toLowerCase()}`, panel.step1.transportMode)}</span></div>
                  <div className="grid gap-2">
                    <label className={label}>{tt("transport_mode", "Transport mode")} *
                      <select className={input} value={panel.step1.transportMode} onChange={(e) => setStep1({ transportMode: e.target.value as SalesTransportMode, loadingMode: e.target.value })}>
                        {SALES_TRANSPORT_MODES.map((m) => <option key={m} value={m}>{tt(`mode_${m.split(" ")[1].toLowerCase()}`, m)}</option>)}
                      </select>
                    </label>
                    <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                      <label className={label}>{by === "vessel" ? `${tt("bl_number", "B/L number")} *` : by === "aircraft" ? t(lang, "plr.awb_no", "AWB Number / Ref") : by === "train" ? t(lang, "plr.rail_ref", "Rail / Wagon Reference") : t(lang, "plr.bilty_ref", "Bilty / Waybill No.")}<input className={input} value={panel.step1.bl} placeholder={by === "vessel" ? "BL12345" : by === "aircraft" ? "AWB-12345678" : by === "train" ? "RW-55021" : "BTY-9801"} onChange={(e) => setStep1({ bl: e.target.value })} /></label>
                      {by === "vessel" && <>
                        <label className={label}>{tt("vessel", "Vessel name")} *<input className={input} value={panel.step1.vessel} placeholder="MSC Anna" data-testid="sld-vessel" onChange={(e) => setStep1({ vessel: e.target.value })} /></label>
                        <label className={label}>{tt("voyage", "Voyage no.")}<input className={input} value={panel.step1.voyage} placeholder="024E" onChange={(e) => setStep1({ voyage: e.target.value })} /></label>
                        <label className={label}>{tt("bl_date", "B/L date")} *<input type="date" className={input} value={panel.step1.blDate} onChange={(e) => setStep1({ blDate: e.target.value })} /></label>
                      </>}
                      {by === "aircraft" && <>
                        <label className={label}>{t(lang, "ldc.aircraft_name", "Aircraft name")}<input className={input} value={panel.step1.aircraftName} placeholder="Boeing 777F" data-testid="sld-aircraft" onChange={(e) => setStep1({ aircraftName: e.target.value })} /></label>
                        <label className={label}>{t(lang, "plr.flight_carrier", "Flight No. / Carrier")}<input className={input} value={panel.step1.flight} placeholder="EK-601" onChange={(e) => setStep1({ flight: e.target.value })} /></label>
                      </>}
                      {by === "train" && <label className={label}>{t(lang, "ldc.train_name", "Train name")}<input className={input} value={panel.step1.trainName} data-testid="sld-train" onChange={(e) => setStep1({ trainName: e.target.value })} /></label>}
                      {by === "truck" && <>
                        <OptionMasterSelect kind="truck_name" testId="sld-truck-name" lang={lang} label={t(lang, "pbk.truck_name", "Truck Name")} value={panel.step1.truckName} onChange={(v) => setStep1({ truckName: v })} />
                        <label className={label}>{t(lang, "plr.vehicle_no", "Vehicle No.")}<input className={input} value={panel.step1.vehicle} placeholder="T-8492" onChange={(e) => setStep1({ vehicle: e.target.value })} /></label>
                        <label className={label}>{t(lang, "plr.driver_name", "Driver Name")}<input className={input} value={panel.step1.driver} onChange={(e) => setStep1({ driver: e.target.value })} /></label>
                        <label className={label}>{t(lang, "plr.driver_mobile", "Driver Contact / Mobile")}<input className={input} dir="ltr" value={panel.step1.driverMobile} onChange={(e) => setStep1({ driverMobile: e.target.value })} /></label>
                        <OptionMasterSelect kind="transport_company" lang={lang} label={t(lang, "plr.transport_company", "Transport Company")} value={panel.step1.transportCompany} onChange={(v) => setStep1({ transportCompany: v })} />
                      </>}
                    </div>
                    {by === "vessel" && <>
                    <ShippingLinePicker label={tt("shipping_line", "Shipping line")} value={panel.step1.shippingLineId} onValueChange={async (id) => {
                      setStep1({ shippingLineId: id });
                      if (!id) return;
                      try { const j = await (await fetch(`/api/erp/shipping-lines/${id}`)).json(); if (j?.shippingLine?.name) setStep1({ shippingLine: j.shippingLine.name }); } catch { /* name stays */ }
                    }} />
                    {panel.step1.shippingLine && !panel.step1.shippingLineId && <p className="text-[10px] font-semibold text-slate-500">{tt("from_booking", "From booking")}: {panel.step1.shippingLine}</p>}
                    </>}
                    <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                      <label className={label}>{tt("departure", "Departure date")}<input type="date" className={input} value={panel.step1.departureDate} onChange={(e) => setStep1({ departureDate: e.target.value })} /></label>
                      <label className={label}>{tt("arrival", "Expected arrival")}<input type="date" className={input} min={panel.step1.departureDate || undefined} value={panel.step1.expectedArrival} onChange={(e) => setStep1({ expectedArrival: e.target.value })} /></label>
                    </div>
                    <label className={label}>{tt("transport_remarks", "Transport remarks")}<input className={input} value={panel.step1.transportRemarks} onChange={(e) => setStep1({ transportRemarks: e.target.value })} /></label>
                  </div>
                </div>
                <div data-testid="sld-parties">
                  <div className="mb-1.5 text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">{t(lang, "plrf.tab_parties", "Parties")}</div>
                  <LoadingPartyLinksFields lang={lang} bookingAccounts={[sideOf(bill?.dr), sideOf(bill?.cr)]} value={panel.step1.partyLinks}
                    onChange={(role, link) => setStep1({ partyLinks: { ...panel.step1.partyLinks, [role]: link }, oldParties: { ...panel.step1.oldParties, ...(role === "notifyParty" ? { notifyParty: "", notifyPartyCompanyId: "" } : role === "importer" ? { consignee: "" } : { shipper: "" }) } })} />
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

        <div className="flex min-w-0 flex-col gap-3" data-testid="sld-details-view">
          <PdCards>
            <PdBranchCard testId="sld-card-bill" icon={<Building2 />} title={tt("card_bill", "Branch & Bill Details")}
              left={[
                { label: tt("sales_booking_no", "Sales booking no."), value: <span dir="ltr">{order.bookingNo || DASH}</span>, tone: "b" },
                { label: tt("branch", "Branch"), value: order.mainBranch || DASH },
                { label: t(lang, "sales_loading.city_branch", "City Branch"), value: order.cityBranch || DASH },
                { label: tt("contract_no", "Contract no."), value: <span dir="ltr">{order.contractNo || DASH}</span> },
                { label: tt("notify_party", "Notify party"), key: "notify", value: (
                  <div data-testid="sld-notify" className="flex flex-col items-end gap-1">
                    {(bill?.notify ?? []).length === 0 && <span className="font-normal text-slate-500">{tt("no_notify", "No notify party added.")}</span>}
                    {(bill?.notify ?? []).map((n) => (
                      <span key={n.companyId} className="inline-flex items-start gap-1 text-end">
                        <span><b className="block">{n.companyName}</b><small className="block text-[11px] font-normal text-slate-500">{n.accountNo} · {n.accountName}{n.location ? ` · ${n.location}` : ""}</small></span>
                        {canLoad && <button type="button" aria-label={tt("remove", "Remove")} className="mt-0.5 text-slate-400 hover:text-rose-600" onClick={() => void saveParties({ notify: (bill?.notify ?? []).filter((x) => x.companyId !== n.companyId) })}><X className="h-3.5 w-3.5" /></button>}
                      </span>
                    ))}
                    {canLoad && <button type="button" data-testid="sld-add-notify" className="rounded-md border border-blue-200 px-2 py-0.5 text-[11.5px] font-bold text-blue-700 hover:bg-blue-50" onClick={() => setNotifyOpen(true)}>+ {tt("add_notify", "Add notify party")}</button>}
                  </div>
                ) },
              ]}
              right={[
                { label: tt("booking_date", "Booking date"), value: <span dir="ltr">{dmy(order.orderDate) || DASH}</span> },
                { label: tt("user_admin", "User admin"), value: order.byUser || DASH },
                { label: t(lang, "sales_loading.country", "Country"), value: order.country || DASH },
                { label: tt("customer", "Customer"), value: order.customer || DASH },
                { label: tt("status", "Status"), value: <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-extrabold", statusTone)}>{statusText}</span> },
              ]} />
            <PdAccountsCard testId="sld-card-accounts" icon={<Users />} title={t(lang, "pd.accounts", "Accounts")} accounts={[
              { tag: "DR", title: tt("card_dr", "Purchase Account (DR)"), code: bill?.dr?.account.no || order.purchaseDR[0] || "", name: bill?.dr?.account.name || order.purchaseDR[1] || "",
                line: [bill?.dr?.account.branch, companyOf(bill?.dr)?.name].filter(Boolean).join(" · "),
                extra: <CompanyPicker testId="sld-card-dr" side={bill?.dr ?? null} tt={tt} open={pin === "dr"} canEdit={canLoad} onToggle={() => setPin(pin === "dr" ? null : "dr")}
                  onPick={async (id) => { setPin(null); await saveParties({ drCompanyId: id }); }} orderId={order.id} onCreated={async (c) => { setPin(null); await saveParties({ drCompanyId: c.id }); }} /> },
              { tag: "CR", title: tt("card_cr", "Sales Account (CR)"), code: bill?.cr?.account.no || order.salesCR[0] || "", name: bill?.cr?.account.name || order.salesCR[1] || "",
                line: [bill?.cr?.account.branch, companyOf(bill?.cr)?.name].filter(Boolean).join(" · "),
                extra: <CompanyPicker testId="sld-card-cr" side={bill?.cr ?? null} tt={tt} open={pin === "cr"} canEdit={canLoad} onToggle={() => setPin(pin === "cr" ? null : "cr")}
                  onPick={async (id) => { setPin(null); await saveParties({ crCompanyId: id }); }} orderId={order.id} onCreated={async (c) => { setPin(null); await saveParties({ crCompanyId: c.id }); }} /> },
            ]} />
            <PdSummaryCard testId="sld-card-summary" icon={<Package />} title={tt("card_summary", "Loading Summary Report")} pct={totals.percent}
              badge={<span className="whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700">{totals.percent}% {tt("loaded", "Loaded")}</span>}
              figures={[
                { label: t(lang, "pd.contract", "Contract"), value: fmt(totals.contract), color: "#0f172a", note: <>{unit} · <span dir="ltr">{fmt(contractGross)} / {fmt(contractNet)} kg</span></> },
                { label: tt("loaded", "Loaded"), value: fmt(round(totals.loaded + (panel?.mode === "new" ? draftQty : 0))), color: "#1d4ed8",
                  note: <><button type="button" className="font-bold text-[#1d4ed8] underline-offset-2 hover:underline" onClick={() => setEntriesOpen(true)}>{t(lang, "pd.prev", "prev")} <span dir="ltr">{fmt(totals.loaded)} {unit}</span> ↗</button> · {t(lang, "pd.now", "now")} <span dir="ltr">{fmt(draftQty)}</span></> },
                { label: tt("remaining", "Remaining"), value: <span data-testid="sld-remaining">{fmt(round(Math.max(0, totals.remaining - (panel?.mode === "new" ? draftQty : 0))))}</span>, color: "#b91c1c",
                  note: <><span dir="ltr">{totals.contract > 0 ? Math.round((totals.remaining / totals.contract) * 100) : 0}%</span> {t(lang, "pd.to_load", "to load")}</> },
              ]}>
              {(financials && order.finalCurrency) || fin ? (
                <div data-testid="sld-finance" className="space-y-1">
                  {financials && order.finalCurrency && <p className="m-0 flex flex-wrap justify-between gap-2 text-[12px] text-slate-600"><span>{tt("contract_amount", "Contract sales amt")}</span><b dir="ltr">{fmt(round(contractAmount, 2))} {order.finalCurrency}</b></p>}
                  {fin && <p className="m-0 flex flex-wrap justify-between gap-2 text-[12px] text-slate-600"><span>{tt("fin_received", "Total received")}</span><b dir="ltr" className="text-[#047857]">{money(fin.received)} {fin.finalCurrency}</b></p>}
                </div>
              ) : null}
              <p className="m-0 text-[11.5px] text-slate-500">{tt("payment_note", "Payment is separate from loading. An outstanding balance stays in Accounts Receivable; it never blocks loading and is not part of Remaining to Load.")}</p>
            </PdSummaryCard>
          </PdCards>

          <PdBillReport
            lang={lang}
            side="sale"
            testId="sld-report"
            title={tt("report_title", "Current Bill Loading Report")}
            note={t(lang, "plr.bill_loading_note", "Physical quantity and weight: contract, loaded and still to load.")}
            goodsCount={Math.max(1, order.goods.length)}
            lines={billLines}
            money={saleMoney}
          />

          <PdHistory
            lang={lang}
            side="sale"
            testId="sld-history"
            title={tt("history_title", "Loading History")}
            unit={unit}
            money={saleMoney}
            entries={entries}
            empty={tt("no_history", "No loading saved yet.")}
          />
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
      {pdPrint ? (() => {
        const advice = <LoadingAdvicePrintViewer lang={lang} dir={dir} say={(k, fb) => t(lang, `pdp.${k}` as never, fb)} request={pdPrint} onClose={() => setPdPrint(null)} />;
        return papers ? <LoadingPapers request={papers.request} onClose={() => { setPapers(null); setPdPrint(null); }} fallback={advice}
          more={<LoadingDocumentsMenuItems first={{ label: pdPrint.kind === "container" ? t(lang, "pdp.p_container_slip", "Container loading slip") : t(lang, "pdp.p_loading_advice", "Loading advice"), onPick: () => setPapers(null) }}
            onPick={(docType) => { const r = papers.list; setPapers(null); setPdPrint(null); setDocReq({ source: "sales_order", docType, billId: order.id, billNo: order.bookingNo, loading: r.length === 1 ? salesLoadingOverride(r[0]) : combineLoadingOverrides(r.map(salesLoadingOverride)) }); }} />} /> : advice;
      })() : null}
      {transferFor && <TransferDialog record={transferFor} order={order} unit={unit} tt={tt} lang={lang} dir={dir} onClose={() => setTransferFor(null)}
        onDone={async (dest, link) => { setTransferFor(null); setDestinationLink(link); setNotice(tt("transfer_done", "Loading {no} transferred to {dest}", { no: loadingNo(transferFor.entry_no), dest: destinationLabel(dest, lang) })); await onChanged(); }} />}
      {notifyOpen && <NotifyPartyModal orderId={order.id} tt={tt} dir={dir} existing={bill?.notify ?? []} onClose={() => setNotifyOpen(false)}
        onAdd={async (n) => { const ok = await saveParties({ notify: [...(bill?.notify ?? []), n] }); if (ok) { setNotifyOpen(false); setNotice(tt("notify_added", "Notify party \"{name}\" added", { name: n.companyName })); } }} />}
    </div>
  );
}

type Tt = (key: string, fallback: string, values?: Record<string, string | number>) => string;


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

/**
 * The company of a DR / CR account on this bill (Bill of Loading shipper / consignee) — the same pin + menu as before,
 * now inside the Accounts card. The menu opens in the card (not floating), so the card never clips it.
 */
function CompanyPicker({ side, tt, open, canEdit, onToggle, onPick, orderId, onCreated, testId }: {
  side: Side | null; tt: Tt; open: boolean; canEdit: boolean; onToggle: () => void;
  onPick: (companyId: string) => void | Promise<void>; orderId: string; onCreated: (c: CompanyLite) => void | Promise<void>; testId: string;
}) {
  const current = side?.companies.find((c) => c.id === side.companyId) ?? null;
  const [creating, setCreating] = useState(false);
  return <div className="mt-1.5" data-testid={testId}>
    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
      <span className="text-slate-500">{tt("company", "Company")}</span>
      <button type="button" data-testid={`${testId}-pin`} disabled={!side || !canEdit} onClick={onToggle} className="inline-flex items-center gap-1 break-words rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-start font-bold text-blue-700 disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950/40">
        <MapPin className="h-3 w-3 shrink-0" /><span>{current?.name || tt("choose_company", "Choose company")}</span><ChevronDown className="h-3 w-3 shrink-0" /></button>
      <span className="text-slate-500">· {tt("companies_in_account", "Companies in account")} <b className="text-slate-700 dark:text-slate-200">{String(side?.companies.length ?? 0)}</b></span>
      {side && <a className="font-bold text-blue-700 hover:underline" href={`/dashboard/accounts/view?accountId=${side.account.id}`}>↗ {tt("open_account", "Open account")}</a>}
    </div>
    {open && side && (
      <div role="menu" className="mt-1.5 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-950">
        <div className="px-2 py-1 text-[10px] font-black uppercase text-slate-500">{tt("companies_of", "Companies of {name}", { name: side.account.name })}</div>
        {side.companies.map((c) => <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === side.companyId} onClick={() => void onPick(c.id)} className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-start text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
          <span className="mt-0.5 w-3.5">{c.id === side.companyId && <Check className="h-3.5 w-3.5 text-emerald-600" />}</span><span><b>{c.name}</b>{(c.city || c.country) && <span className="block text-[10px] text-slate-500">📍 {[c.city, c.country].filter(Boolean).join(", ")}</span>}</span></button>)}
        {side.companies.length === 0 && <p className="px-2 py-1 text-[11px] text-slate-500">{tt("no_companies", "No company under this account yet.")}</p>}
        <div className="my-1 border-t dark:border-slate-800" />
        {creating ? <NewCompanyForm orderId={orderId} accountId={side.account.id} tt={tt} onCancel={() => setCreating(false)} onCreated={async (c) => { setCreating(false); await onCreated(c); }} />
          : <button type="button" className="w-full rounded px-2 py-1.5 text-start text-xs font-bold text-emerald-700 hover:bg-emerald-50" onClick={() => setCreating(true)}>+ {tt("new_company", "New Company")}</button>}
      </div>
    )}
  </div>;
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
