"use client";

/**
 * The entry form of the four transport ways: BL Entry (sea), Truck Entry (road), Air Entry (air), Train Entry (rail).
 * One form; words, fields and where they are kept come from lib/shipping/transport-entries.ts. `readOnly` opens the same page to look only.
 */
import { printStore } from "@/lib/store/print-store";
import { DownloadActionIcon } from "@/components/ui/download-action-icon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Edit2, Eye, FileCheck, MoreVertical, Plane, Copy, Printer, Save, Send, Ship, TrainFront, Trash2, Truck, X, type LucideIcon } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoNewBtn } from "@/components/design/demo-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/search-select";
import { OptionMasterSelect } from "@/components/ui/option-master-select";
import { WarehousePicker } from "@/features/warehouses/components/warehouse-picker";
import { AccountCompanyPartyPicker } from "@/features/purchases/components/loading-party-pickers";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import { EntryRouteFields, EntryRouteStrip, ShippingLineSelect, TruckSelect } from "@/features/shipping/components/entry-parts";
import { BiltyButtons, BiltyFields } from "@/features/shipping/components/bilty-fields";
import { biltyOf, lastHead, type Bilty } from "@/lib/shipping/bilty";
import type { PartyRole } from "@/lib/purchases/loading-party-links";
import { CONTAINER_FIELDS, datesInOrder, emptyRoute, fieldsOfRoute, goodsWithContainers, routeFromOrder, routeFromRecord, withContainers, type EntryParties, type EntryRoute } from "@/lib/shipping/entry-route";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { Th } from "@/components/ui/translated-th";
import { GoodsPicker, type GoodsPickerValue } from "@/features/goods-master/components/goods-picker";
import { apiGet } from "@/lib/api/client";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { escapeHtml as esc } from "@/lib/reports/erp-report-template-builder";
import { calculateBlGoodsItem, type BlGoodsItem } from "@/lib/shipping/entry-goods";
import { openTransportPrint } from "@/lib/reports/transport-entry-print";
import { ENTRY_STATUSES, MODES, bodyFromForm, emptyEntryForm, formFromOrder, formFromRecord, goodsFromOrder, orderParts, problemOf, statusWord, totalsOf, wayFields, type EntryField, type EntryMode, type FormKey, type Word } from "@/lib/shipping/transport-entries";

export { calculateBlGoodsItem, type BlGoodsItem };

type LedgerOption = { id: string; name: string; code?: string | null };
export const MODE_ICONS: Record<EntryMode, LucideIcon> = { sea: Ship, road: Truck, air: Plane, rail: TrainFront };

const emptyDraftGoods = {
  goodsId: "",
  goodsVariationId: "",
  goodsChsCode: "",
  goodsOriginCountryId: "",
  goodsName: "",
  goodsSize: "",
  goodsBrand: "",
  goodsOrigin: "",
  hsCode: "",
  containerNo: "",
  sealNo: "",
  containerType: "",
  containerSize: "",
  divideKg: null as number | null,
  allotName: "",
  warehouseId: "",
  warehouse: "",
  wAccId: "",
  wAcc: "",
  qtyName: "BAGS",
  qtyNo: "",
  qtyKgs: "",
  emptyPerBag: "",
  priceType: "P/KGs",
  divideType: "D/KGs",
  currency1: "USD",
  rate1: "",
  op: "*",
  currency2: "USD",
  rate2: "",
  qualityReportStatus: "" // no inspection input on this form: a line is "not inspected" until a real result is recorded
};

const CURRENCIES = ["USD", "AED", "PKR", "AFN", "IRR", "INR", "CNY", "EUR", "SAR", "UZS", "TJS", "TMT"];

function money(value: number | string | null | undefined, maxDec = 2) {
  const n = Number(value ?? 0);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: maxDec });
}

export function BlEntryView({
  mode = "sea",
  initialRecord: openedRecord = null,
  readOnly = false,
  onEdit,
  onSaved,
  onBack
}: {
  mode?: EntryMode;
  /** the saved record, as the register read it */
  initialRecord?: any;
  readOnly?: boolean;
  onEdit?: () => void;
  onSaved?: (message: string) => void;
  onBack?: () => void;
}) {
  const lang = useActiveLanguage() || "en";
  const _ = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);
  // a form label without its required-field mark; the mark is added only where saving really needs the field
  const plain = (key: Parameters<typeof t>[1], fallback: string) => _(key, fallback).replace(/\s*\*\s*$/, "");
  const word = (w: Word) => t(lang, w[0] as never, w[1]).replace(/\s*\*\s*$/, "");
  const m = MODES[mode], Icon = MODE_ICONS[mode];
  // the stored BL type is a fixed value; show its label in the viewer's language
  const blTypeLabel = (v: string) =>
    v === "New BL" ? _("ble.opt_new_bl", "New BL") : v === "Old BL" ? _("ble.opt_old_bl", "Old BL") : v === "Edit BL" ? _("ble.opt_edit_bl", "Edit BL") : v;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);

  const [ledgers, setLedgers] = useState<LedgerOption[]>([]);
  /** the entry as it stands in the register: the one that was opened, or the one the first Save made */
  const [record, setRecord] = useState<any>(openedRecord);
  /** customer order parts that already have an entry of this way, with its number */
  const [made, setMade] = useState<Record<string, string>>({});
  const [handover, setHandover] = useState(false);
  const [orders, setOrders] = useState<Record<string, any>[]>([]);
  const [ordersState, setOrdersState] = useState<"loading" | "ready" | "failed">("loading");
  const [form, setForm] = useState(() => (openedRecord ? formFromRecord(openedRecord) : emptyEntryForm(mode)));
  const [goodsItems, setGoodsItems] = useState<BlGoodsItem[]>(() => (Array.isArray(openedRecord?.report_payload?.goodsItems) ? goodsWithContainers(mode, formFromRecord(openedRecord), openedRecord.report_payload.goodsItems) : []));
  const [route, setRouteState] = useState<EntryRoute>(() => (openedRecord ? routeFromRecord(openedRecord) : emptyRoute()));
  const [partyLinks, setPartyLinks] = useState<EntryParties>(() => openedRecord?.report_payload?.partyLinks ?? {});
  /** truck entries read with the form: the top of the bilty comes back from the last one of the same branch */
  const [heads, setHeads] = useState<any[]>([]);
  /** a truck entry also carries its route bilty and freight bilty */
  const [bilty, setBilty] = useState<Bilty>(() => biltyOf(openedRecord?.report_payload?.bilty));
  const setRoute = useCallback((next: EntryRoute) => { setRouteState(next); setForm((f) => ({ ...f, ...fieldsOfRoute(next) })); setEntryError(""); }, []);
  const setParty = (role: PartyRole, next: EntryParties[PartyRole]) => { setPartyLinks((x) => ({ ...x, [role]: next })); setForm((f) => ({ ...f, [role]: next?.companyName ?? "" })); setEntryError(""); };
  const [draftGoods, setDraftGoods] = useState(emptyDraftGoods);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [activeRowMenuIdx, setActiveRowMenuIdx] = useState<number | null>(null);
  const [qualityModalItem, setQualityModalItem] = useState<BlGoodsItem | null>(null);
  const [viewDetailsItem, setViewDetailsItem] = useState<BlGoodsItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [entryError, setEntryError] = useState("");
  const [activeStep, setActiveStep] = useState(1);
  const hasContainers = CONTAINER_FIELDS[mode];
  /** the entry as every reader sees it: its containers are those of its goods */
  const paper = useMemo(() => withContainers(mode, form, goodsItems), [mode, form, goodsItems]);
  // scanned documents are bills of lading: only the sea form takes one
  const intake = useIntakeDraft(mode === "sea" ? "shipping_bl_records" : "");

  // The lists of the form. A list that cannot be read leaves its field free to write.
  useEffect(() => {
    if (readOnly) return;
    let live = true;
    void apiGet<any>(`/api/erp/shipping/bl-records?limit=300&mode=${mode}`).then((res) => {
      if (!live) return;
      setLedgers(res?.filters?.ledgers ?? []);
      if (mode === "road") setHeads(res?.records ?? []);
      setMade(Object.fromEntries((res?.records ?? []).filter((x: any) => x.report_payload?.orderId).map((x: any) => [`${x.report_payload.orderId}|${x.report_payload.orderPart ?? ""}`, String(x.bl_number ?? "")])));
    }).catch(() => null);
    if (!openedRecord) {
      void apiGet<any>("/api/erp/clearing-agent/customer-order")
        .then((res) => { if (live) { setOrders(Array.isArray(res) ? res : res?.data ?? []); setOrdersState("ready"); } })
        .catch(() => { if (live) setOrdersState("failed"); });
    }
    return () => { live = false; };
  }, [mode, readOnly, openedRecord]);

  // Overlay AI-extracted values from Intake Draft
  useEffect(() => {
    if (!intake.draft) return;
    const p = intake.payload;
    // one scanned container waits on the first goods line
    const one = (v: unknown) => { const list = (Array.isArray(v) ? v : [v]).filter(Boolean).map(String); return list.length === 1 && !list[0].includes(",") ? list[0] : ""; };
    setDraftGoods((d) => ({ ...d, containerNo: one(p.containerNumbers) || d.containerNo, sealNo: one(p.sealNumbers) || d.sealNo }));
    setForm((current) => {
      const next = { ...current };
      if (p.blNumber) next.blNumber = String(p.blNumber);
      if (p.bookingNumber) next.bookingNo = String(p.bookingNumber);
      if (p.vesselName) {
        next.vesselName = String(p.vesselName);
      }
      if (p.voyageNumber) next.voyageNumber = String(p.voyageNumber);
      if (p.portOfLoading) next.loadingPort = String(p.portOfLoading);
      if (p.portOfDischarge) next.dischargePort = String(p.portOfDischarge);
      if (p.shippingLineName) next.shippingLineName = String(p.shippingLineName);
      if (p.shipperName) next.exporter = String(p.shipperName);
      if (p.consigneeName) next.importer = String(p.consigneeName);
      if (p.blDate) next.issueDate = String(p.blDate);
      if (p.eta) next.eta = String(p.eta);
      if (p.etd) next.etd = String(p.etd);
      if (p.containerNumbers) next.containerNumber = Array.isArray(p.containerNumbers) ? p.containerNumbers.filter(Boolean).join(", ") : String(p.containerNumbers);
      setRouteState((x) => ({ ...x, loading: { ...x.loading, place: next.loadingPort, date: next.etd }, receiving: { ...x.receiving, place: next.dischargePort, date: next.eta } }));
      if (p.sealNumbers) next.sealNumber = Array.isArray(p.sealNumbers) ? p.sealNumbers.filter(Boolean).join(", ") : String(p.sealNumbers);
      return next;
    });
  }, [intake.draft]);
  const headBranch = form.cityBranchId;
  useEffect(() => { const head = lastHead(heads, headBranch); if (head) setBilty((b) => (Object.values(b.head).some(Boolean) ? b : { ...b, head })); }, [heads, headBranch]);
  const parts = useMemo(() => orderParts(orders, mode), [orders, mode]);
  function fillFromOrder(value: string) {
    const picked = parts.find((p) => p.value === value);
    if (!picked) return;
    const next = formFromOrder(mode, form, picked.order, picked.part), way = routeFromOrder(picked.order, picked.part, next);
    setForm({ ...next, ...fieldsOfRoute(way) });
    setRouteState(way);
    setPartyLinks({});
    // the customer's own account number stands in the account master
    if (picked.order.customer_id) void apiGet<{ accounts?: { no: string }[] }>(`/api/erp/purchases/loading-parties?customerId=${encodeURIComponent(String(picked.order.customer_id))}`).then((x) => { const no = x?.accounts?.[0]?.no; if (no) setForm((f) => (f.orderId === String(picked.order.id) ? { ...f, customerAccountNo: no } : f)); }).catch(() => null);
    const cargo = goodsWithContainers(mode, next, goodsFromOrder(picked.order));
    if (cargo.length) setGoodsItems((items) => [...items.filter((i) => !String(i.id).startsWith("order-")), ...cargo]);
    setEntryError("");
    setNote(_("tent.order_filled", "Filled from order {no}. Check it and save.").replace("{no}", String(picked.order.order_no ?? "")));
  }

  // Live item draft calculations
  const liveDraftCalc = useMemo(() => calculateBlGoodsItem(draftGoods), [draftGoods]);

  // Grand totals across all goods lines
  const grandTotals = useMemo(() => ({ ...totalsOf(goodsItems), currency: goodsItems[0]?.currency2 || form.currencyCode || "USD" }), [goodsItems, form.currencyCode]);

  function updateField(field: FormKey, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setEntryError("");
  }

  function updateDraftGoods(field: keyof typeof emptyDraftGoods, value: string) {
    setDraftGoods((current) => ({ ...current, [field]: value }));
    setErrorMessage("");
  }

  // Handle Add or Update Item in Goods Container Report
  function handleSubmitGoodsItem(): BlGoodsItem[] | null {
    setErrorMessage("");
    if (!draftGoods.goodsName.trim()) {
      setErrorMessage(_("ble.err_select_good", "Please select a good item."));
      return null;
    }
    const qtyNo = Number(draftGoods.qtyNo) || 0;
    const qtyKgs = Number(draftGoods.qtyKgs) || 0;
    if (qtyNo <= 0 || qtyKgs <= 0) {
      setErrorMessage(_("ble.err_invalid_qty", "Quantity No and Quantity KGS must be greater than zero."));
      return null;
    }

    const calc = calculateBlGoodsItem(draftGoods);
    if (calc.netWeight < 0) {
      setErrorMessage(_("ble.err_negative_net_weight", "Net weight cannot be negative. Empty packing weight exceeds total weight."));
      return null;
    }

    // Check duplicate
    const isDuplicate = goodsItems.some((item, idx) => {
      if (editingIdx !== null && idx === editingIdx) return false;
      return (
        item.goodsName.trim().toLowerCase() === draftGoods.goodsName.trim().toLowerCase() &&
        (item.allotName || "").trim().toLowerCase() === (draftGoods.allotName || "").trim().toLowerCase() &&
        (item.warehouse || "").trim().toLowerCase() === (draftGoods.warehouse || "").trim().toLowerCase() &&
        (item.containerNo || "").trim().toLowerCase() === draftGoods.containerNo.trim().toLowerCase()
      );
    });

    if (isDuplicate) {
      setErrorMessage(_("ble.err_duplicate_good", "This good is already added to the container report."));
      return null;
    }

    const newItem: BlGoodsItem = {
      id: editingIdx !== null ? goodsItems[editingIdx].id : `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      goodsId: draftGoods.goodsId || null,
      goodsVariationId: draftGoods.goodsVariationId || null,
      goodsName: draftGoods.goodsName.trim(),
      goodsSize: draftGoods.goodsSize.trim(),
      goodsBrand: draftGoods.goodsBrand.trim(),
      goodsOrigin: draftGoods.goodsOrigin.trim(),
      hsCode: draftGoods.hsCode.trim(),
      containerNo: draftGoods.containerNo.trim(),
      sealNo: draftGoods.sealNo.trim(),
      containerType: draftGoods.containerType,
      containerSize: draftGoods.containerSize,
      divideKg: draftGoods.divideKg,
      allotName: draftGoods.allotName.trim(),
      warehouseId: draftGoods.warehouseId || null,
      warehouse: draftGoods.warehouse.trim(),
      wAccId: draftGoods.wAccId || null,
      wAcc: draftGoods.wAcc.trim(),
      qtyName: draftGoods.qtyName || "BAGS",
      qtyNo,
      qtyKgs,
      totalGrossWeight: calc.totalGrossWeight,
      emptyPerBag: Number(draftGoods.emptyPerBag) || 0,
      totalEmptyWeight: calc.totalEmptyWeight,
      netWeight: calc.netWeight,
      priceType: draftGoods.priceType,
      divideType: draftGoods.divideType,
      currency1: draftGoods.currency1,
      rate1: Number(draftGoods.rate1) || 0,
      op: draftGoods.op,
      currency2: draftGoods.currency2,
      rate2: Number(draftGoods.rate2) || 0,
      primaryAmount: calc.primaryAmount,
      finalAmount: calc.finalAmount,
      qualityReportStatus: draftGoods.qualityReportStatus
    };

    const next = editingIdx !== null ? goodsItems.map((x, i) => (i === editingIdx ? newItem : x)) : [...goodsItems, newItem];
    setGoodsItems(next);
    setEditingIdx(null);

    // Reset draft fields for next item entry
    setDraftGoods((prev) => ({
      ...emptyDraftGoods,
      currency1: prev.currency1,
      rate1: prev.rate1,
      currency2: prev.currency2,
      rate2: prev.rate2,
      priceType: prev.priceType,
      divideType: prev.divideType
    }));
    setActiveRowMenuIdx(null);
    return next;
  }

  /** `copy` writes the same goods again for another container */
  function handleEditItem(idx: number, copy = false) {
    const item = goodsItems[idx];
    if (!item) return;
    setDraftGoods({
      goodsId: item.goodsId || "",
      goodsVariationId: item.goodsVariationId || "",
      goodsChsCode: "",
      goodsOriginCountryId: "",
      goodsName: item.goodsName,
      goodsSize: item.goodsSize,
      goodsBrand: item.goodsBrand,
      goodsOrigin: item.goodsOrigin,
      hsCode: item.hsCode,
      containerNo: copy ? "" : item.containerNo || "",
      sealNo: copy ? "" : item.sealNo || "",
      containerType: item.containerType || "",
      containerSize: item.containerSize || "",
      divideKg: item.divideKg ?? null,
      allotName: item.allotName,
      warehouseId: item.warehouseId || "",
      warehouse: item.warehouse,
      wAccId: item.wAccId || "",
      wAcc: item.wAcc,
      qtyName: item.qtyName,
      qtyNo: String(item.qtyNo),
      qtyKgs: String(item.qtyKgs),
      emptyPerBag: String(item.emptyPerBag),
      priceType: item.priceType,
      divideType: item.divideType,
      currency1: item.currency1,
      rate1: String(item.rate1),
      op: item.op,
      currency2: item.currency2,
      rate2: String(item.rate2),
      qualityReportStatus: item.qualityReportStatus || ""
    });
    setEditingIdx(copy ? null : idx);
    setErrorMessage("");
    setActiveStep(3);
    setActiveRowMenuIdx(null);
  }

  function handleDeleteItem(idx: number) {
    if (!confirm(_("ble.confirm_delete_item", "Are you sure you want to remove this item from the container report?"))) return;
    setGoodsItems((prev) => prev.filter((_, i) => i !== idx));
    if (editingIdx === idx) {
      setEditingIdx(null);
      setDraftGoods(emptyDraftGoods);
    }
    setActiveRowMenuIdx(null);
  }

  function handleClearAllGoods() {
    if (!confirm(_("tent.confirm_clear", "Clear everything written on this form?"))) return;
    setGoodsItems([]);
    setDraftGoods(emptyDraftGoods);
    setEditingIdx(null);
  }

  function handleClearEntry() {
    if (!confirm(_("tent.confirm_clear", "Clear everything written on this form?"))) return;
    // the record itself, its branch and its order stay: only what was written is cleared
    setForm((f) => ({ ...emptyEntryForm(mode), id: f.id, countryId: f.countryId, countryBranchId: f.countryBranchId, cityBranchId: f.cityBranchId, ledgerId: f.ledgerId, clearingAgentId: f.clearingAgentId, currencyCode: f.currencyCode, ...(f.id ? { orderId: f.orderId, orderNo: f.orderNo, orderPart: f.orderPart } : {}) }));
    setGoodsItems([]);
    setRouteState(emptyRoute());
    setPartyLinks({});
    setBilty((b) => biltyOf(null, b.head));
    setDraftGoods(emptyDraftGoods);
    setEditingIdx(null);
    setNote("");
  }

  /** Saves the entry and stays on it. A draft may still have open fields; they are named. Gives the saved record, or null. */
  async function saveRecord(): Promise<any | null> {
    setEntryError("");
    // goods still standing in the fields of step 3 belong to the entry: they go on the list first
    const goods = draftGoods.goodsName.trim() ? handleSubmitGoodsItem() : goodsItems;
    if (!goods) { setActiveStep(3); return null; }
    const entry = withContainers(mode, form, goods), way: EntryRoute = { ...route, transit: route.transit.filter((x) => x.country || x.entry || x.exit) };
    const problem = problemOf(mode, entry);
    const open = problem?.later && form.shipmentStatus === "draft" ? problem : null;
    if (problem && !open) {
      setActiveStep(problem.step);
      setEntryError(word(problem.word).replace("{name}", problem.name ? word(problem.name) : ""));
      return null;
    }
    if (!datesInOrder(route)) {
      setActiveStep(2);
      setEntryError(_("tent.err_dates", "The dates of the way are not in order. Loading comes first, then transit, then receiving."));
      return null;
    }
    setSaving(true);
    try {
      const body = bodyFromForm(mode, entry, goods, record, { route: way, partyLinks, bilty });
      const res = await fetch("/api/erp/shipping/bl-records", { method: record ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error?.message ?? _("ble.err_save", "Unable to save B/L record"));
      if (json.data?.recordId && intake.draft) await intake.consume(String(json.data.recordId));
      const id = String(json.data?.recordId ?? json.data?.record?.id ?? record?.id), number = String(json.data?.blNumber ?? json.data?.record?.bl_number ?? body.blNumber);
      // read it back, so the next Save changes this entry and knows its branch
      const saved = (await apiGet<any>(`/api/erp/shipping/bl-records?mode=${mode}&id=${encodeURIComponent(id)}`).catch(() => null))?.records?.find((x: any) => x.id === id) ?? { ...(record ?? {}), id, bl_number: number, report_payload: { ...body.reportPayload, orderId: form.orderId || null, orderNo: form.orderNo || null } };
      setRecord(saved);
      const back = formFromRecord(saved);
      setForm((f) => ({ ...f, id, blNumber: number, countryId: back.countryId, countryBranchId: back.countryBranchId, cityBranchId: back.cityBranchId, clearingAgentId: back.clearingAgentId || f.clearingAgentId, orderNo: back.orderNo || f.orderNo }));
      setNote([_("tent.saved", "Entry saved: {no}").replace("{no}", number), open?.name ? _("tent.still_open", "Saved as a draft. Still to write: {name}").replace("{name}", word(open.name)) : ""].filter(Boolean).join(" · "));
      onSaved?.(number);
      return saved;
    } catch (error) {
      setEntryError(error instanceof Error ? error.message : _("ble.err_save", "Unable to save B/L record"));
      return null;
    } finally {
      setSaving(false);
    }
  }
  const sendToUser = async () => { const saved = await saveRecord(); if (saved) setHandover(true); };

  const fields = wayFields(m);
  /** a field's value as it is read: a choice in the reader's language */
  const shown = (f: EntryField) => { const v = paper[f.key], o = f.options?.find((x) => x.value === v); return o ? word(o.word) : v; };
  const facts: Array<{ title: string; tone: string; rows: Array<[string, string, boolean?]> }> = [
    { title: _("tent.entry", "Entry"), tone: "text-blue-700 dark:text-cyan-400", rows: [
      [word(m.doc.word), form.blNumber, true], [plain("ble.lbl_issue_date", "Issue Date"), form.issueDate, true], [plain("ble.lbl_issue_serial", "Issue Serial No"), form.issueSerial, true],
      ...(mode === "sea" ? [[_("ble.lbl_bl_type", "BL Type"), blTypeLabel(form.blType)] as [string, string]] : []), [_("bler.col_status", "Status"), word(statusWord(form.shipmentStatus))], [_("tent.order_no", "Order No."), form.orderNo, true] ] },
    { title: _("tent.transport", "Transport"), tone: "text-amber-700 dark:text-amber-400", rows: fields.filter((f) => f !== m.doc && ![m.from, m.to].includes(f) && f.type !== "date").map((f) => [word(f.word), shown(f), f.ltr]) },
    { title: _("tent.parties", "Parties"), tone: "text-slate-700 dark:text-slate-300", rows: [[_("com.customer", "Customer"), form.customerName], [plain("ble.lbl_importer", "Importer"), form.importer], [plain("ble.lbl_exporter", "Exporter"), form.exporter], [plain("ble.lbl_notify_party", "Notify Party"), form.notifyParty], [plain("ble.lbl_customer_account", "Customer Account No"), form.customerAccountNo, true]] },
    { title: _("ble.ms_booking", "Booking Details"), tone: "text-slate-700 dark:text-slate-300", rows: [[plain("ble.lbl_booking_no", "Booking No"), form.bookingNo, true], [plain("ble.lbl_booking_company_name", "Booking Company Name"), form.bookingCompanyName], [plain("ble.lbl_booking_date", "Booking Date"), form.bookingDate, true], [plain("ble.lbl_shipment_type", "Shipment Type"), word([`ble.opt_${form.shipmentType.toLowerCase()}`, form.shipmentType])]] },
    { title: _("ble.lbl_remarks", "Remarks"), tone: "text-slate-700 dark:text-slate-300", rows: [["", form.carrierRemarks]] }
  ];

  // the entry in the ERP's own print template
  const handlePrintReport = () => void openTransportPrint({ lang: lang as never, mode, form: paper, goods: goodsItems, route });

  // Export CSV
  function exportCsv() {
    const headers = [
      _("ble.gt_sr", "SR#"),
      _("ble.gt_good_name", "Good Name"),
      _("ble.lbl_size", "Size"),
      _("ble.lbl_brand", "Brand"),
      _("ble.lbl_origin", "Origin"),
      _("ble.lbl_hs_code", "HS Code"),
      _("ble.lbl_allot_name", "Allot Name"),
      _("ble.lbl_warehouse", "Warehouse"),
      _("ble.lbl_qty_name", "Qty Name"),
      _("ble.gt_qty_no", "Qty No"),
      _("ble.gt_total_gross_kg", "Total Gross KG"),
      _("ble.lbl_empty_per_bag", "Empty/Bag KG"),
      _("ble.gt_net_weight_kg", "Net Weight KG"),
      _("ble.lbl_price_type", "Price Type"),
      _("ble.lbl_divide_type", "Divide Type"),
      _("ble.lbl_primary_cur", "Primary Cur"),
      _("ble.lbl_op", "OP"),
      _("ble.lbl_secondary_cur", "Secondary Cur"),
      _("ble.lbl_final_amount", "Final Amount")
    ];

    const rows = goodsItems.map((item, i) => [
      String(i + 1).padStart(2, "0"),
      item.goodsName,
      item.goodsSize,
      item.goodsBrand,
      item.goodsOrigin,
      item.hsCode,
      item.allotName,
      item.warehouse,
      item.qtyName,
      item.qtyNo,
      item.totalGrossWeight,
      item.emptyPerBag,
      item.netWeight,
      item.priceType,
      item.divideType,
      `${item.currency1} ${item.rate1}`,
      item.op,
      `${item.currency2} ${item.rate2}`,
      item.finalAmount
    ]);

    const csv = [headers, ...rows].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${m.prefix.toLowerCase()}-goods-${form.blNumber || "entry"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const input = (f: EntryField) => {
    const v = form[f.key], label = `${word(f.word)}${f.must ? " *" : ""}`;
    if (f.type === "carrier") return <ShippingLineSelect key={f.key} lang={lang} label={label} id={form.shippingLineId} name={v} onChange={(id, name) => { setForm((x) => ({ ...x, shippingLineId: id, shippingLineName: name })); setEntryError(""); }} />;
    if (mode === "road" && f.key === "containerNumber") return <TruckSelect key={f.key} lang={lang} label={label} value={v} onChange={(p) => { setForm((x) => ({ ...x, containerNumber: p.number, driverName: p.driver ?? x.driverName, driverPhone: p.phone ?? x.driverPhone, shippingLineName: x.shippingLineName || (p.company ?? ""), containerType: x.containerType || (p.type ?? "") })); setEntryError(""); }} />;
    if (f.master) return <OptionMasterSelect key={f.key} kind={f.master} lang={lang} testId={`entry-${f.key}`} label={label} value={v} extra={(f.options ?? []).map((o) => ({ value: o.value, label: word(o.word) }))} onChange={(x) => updateField(f.key, x)} />;
    if (f.type === "select") {
      const known = (f.options ?? []).map((o) => ({ value: o.value, label: word(o.word) }));
      return <Field key={f.key} name={f.key} label={label} value={v} onChange={(x) => updateField(f.key, x)} asSelect options={[{ value: "", label: "—" }, ...known, ...(v && !known.some((o) => o.value === v) ? [{ value: v, label: v }] : [])]} />;
    }
    return <Field key={f.key} name={f.key} label={label} type={f.type ?? "text"} value={v} onChange={(x) => updateField(f.key, x)} ltr={f.ltr || f.type === "date"}
      placeholder={f.auto ? _("tent.number_later", "Made when you save") : undefined} />;
  };

  const sub = "block text-[10.5px] text-slate-600 dark:text-slate-400", num = "whitespace-nowrap px-1.5 py-2 text-end font-mono";
  /** written elsewhere: the way in the loading, transit and receiving fields, the containers on the goods */
  const elsewhere: string[] = [m.from.key, m.to.key, "etd", "eta", ...(hasContainers ? [hasContainers.no, "sealNumber", ...(hasContainers.type ? ["containerType"] : [])] : [])];
  /** the three buttons at the end of every step: Save, hand over to a colleague, go on */
  const stepButtons = (next: number | null) => (
    <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800" data-testid="step-buttons">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" data-testid="step-save" disabled={saving} onClick={() => void saveRecord()} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"><Save className="h-3.5 w-3.5" />{saving ? _("tent.saving", "Saving...") : _("common.save", "Save")}</button>
        <button type="button" data-testid="step-send" disabled={saving} onClick={() => void sendToUser()} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2 text-xs font-bold text-blue-800 hover:bg-blue-50 disabled:opacity-60 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"><Send className="h-3.5 w-3.5 rtl:-scale-x-100" />{_("tent.send_user", "Send to a user")}</button>
      </div>
      <div className="flex gap-2">
        {activeStep > 1 ? <button type="button" onClick={() => setActiveStep(activeStep - 1)} className="h-9 flex-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{_("common.back", "Back")}</button> : null}
        {next ? <button type="button" data-testid="step-next" onClick={() => setActiveStep(next)} className="h-9 flex-1 rounded-lg bg-blue-700 text-xs font-bold text-white hover:bg-blue-800">{_("ble.btn_next", "Next")}</button> : null}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1780px] space-y-3 print:bg-white print:text-slate-950" dir={isRtl ? "rtl" : "ltr"} data-testid={`entry-form-${mode}`}>
      <DemoTopBar
        icon={<Icon />}
        title={word(m.formTitle)}
        testId="entry-top"
        chips={[word(statusWord(form.shipmentStatus)), ...(form.id ? [readOnly ? <span key="n" dir="ltr">{form.blNumber}</span> : _("tent.editing", "Changing {no}").replace("{no}", form.blNumber)] : [])]}
        onBack={onBack}
        backLabel={_("common.back", "Back")}
      >
        <button type="button" className={demoGhostBtn} onClick={handlePrintReport}><Printer className="h-3.5 w-3.5" />{_("common.print", "Print")}</button>
        {mode === "road" ? <BiltyButtons lang={lang} bilty={bilty} form={paper} goods={goodsItems} className={demoGhostBtn} /> : null}
        <button type="button" className={demoGhostBtn} onClick={exportCsv}><DownloadActionIcon className="h-3.5 w-3.5" />{_("ble.menu_csv", "Export CSV")}</button>
        {readOnly
          ? onEdit && <button type="button" className={demoNewBtn} onClick={onEdit}><Edit2 className="h-3.5 w-3.5" />{_("common.edit", "Edit")}</button>
          : <button type="button" data-testid="entry-save" className={demoNewBtn} onClick={() => void saveRecord()} disabled={saving}><Save className="h-3.5 w-3.5" />{saving ? _("tent.saving", "Saving...") : _("common.save", "Save")}</button>}
      </DemoTopBar>
      {entryError ? <p role="alert" className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{entryError}</p> : null}
      {note ? <p role="status" className="m-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{note}</p> : null}

      <div className={cn("grid gap-3 rounded-lg bg-white dark:bg-[#080d19] p-3 text-slate-900 dark:text-slate-100", !readOnly && "xl:grid-cols-[400px_minmax(0,1fr)]")}>
        {/* Left Panel */}
        {readOnly ? null : (
        <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1424] p-2.5">
          {/* Top 3 Step Buttons */}
          <div className={cn("grid gap-1", mode === "road" ? "grid-cols-4" : "grid-cols-3")}>
            {([
              [1, _("ble.step1_label", "1) Parties")],
              [2, word(m.step)],
              [3, _("ble.step3_label", "3) Goods Entry")],
              ...(mode === "road" ? [[4, _("bilty.step", "4) Bilty")] as const] : [])
            ] as ReadonlyArray<readonly [number, string]>).map(([step, label]) => (
              <button
                key={step}
                type="button"
                aria-pressed={activeStep === step}
                onClick={() => setActiveStep(step)}
                className={cn(
                  "min-h-8 rounded border px-1 text-[11px] font-bold transition",
                  activeStep === step
                    ? "border-blue-500 bg-blue-600 text-white shadow-sm"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* STEP 1: order, parties & booking */}
          {activeStep === 1 ? (
            <div className="space-y-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-2.5">
              {!form.id ? (
                <div className="space-y-1" data-testid="entry-order-pick">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{_("tent.order_pick", "Fill from a customer order")}</Label>
                  {ordersState === "failed" ? <p className="m-0 text-[11px] text-amber-700 dark:text-amber-400">{_("tent.order_failed", "The customer orders could not be read. You can still write the entry by hand.")}</p>
                    : ordersState === "ready" && !parts.length ? <p className="m-0 text-[11px] text-slate-600 dark:text-slate-400">{_("tent.order_none", "No customer order goes this way yet.")}</p>
                    : <SearchSelect value={form.orderId ? `${form.orderId}|${form.orderPart}` : ""} loading={ordersState === "loading"} placeholder={_("tent.order_choose", "Choose an order...")} onValueChange={fillFromOrder}
                        options={[...parts].sort((a, b) => Number(Boolean(made[a.value])) - Number(Boolean(made[b.value]))).map((p) => ({ value: p.value, label: [made[p.value] ? `✓ ${made[p.value]}` : "", p.order.order_no, p.order.customer_name, [p.part.from, p.part.to].filter(Boolean).join(isRtl ? " ← " : " → ")].filter(Boolean).join(" · "), keywords: [p.order.order_no, p.order.customer_name, p.order.importer_name, p.order.exporter_name].filter(Boolean).join(" ") }))} />}
                </div>
              ) : form.orderNo ? <p className="m-0 text-[11px] text-slate-700 dark:text-slate-300">{_("tent.order_no", "Order No.")}: <b dir="ltr">{form.orderNo}</b></p> : null}
              {form.customerName || form.customerAccountNo ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 dark:border-blue-900 dark:bg-blue-950/40" data-testid="entry-customer">
                  <span className="block text-[11px] text-slate-600 dark:text-slate-400">{_("tent.customer_account", "Customer account")}</span>
                  <b className="block break-words text-xs text-slate-900 dark:text-slate-100">{form.customerName || "—"}</b>
                  <bdi dir="ltr" className="font-mono text-xs font-bold text-blue-800 dark:text-blue-300">{form.customerAccountNo || "—"}</bdi>
                </div>
              ) : null}
              {(["importer", "exporter", "notifyParty"] as const).map((role) => (
                <div key={role} data-testid={`entry-${role}`}>
                  <AccountCompanyPartyPicker role={role} lang={lang} allowText required={role !== "notifyParty"} onChange={(next) => setParty(role, next)}
                    value={form[role] ? (partyLinks[role] ?? { accountId: "", accountNo: "", accountName: "", companyId: "", companyName: form[role] }) : null} />
                </div>
              ))}
              <div className="grid grid-cols-2 items-end gap-2">
                <Field label={plain("ble.lbl_shipment_type", "Shipment Type")} name="shipmentType" value={form.shipmentType} onChange={(v) => updateField("shipmentType", v)} asSelect
                  options={[{ value: "Import", label: _("ble.opt_import", "Import") }, { value: "Export", label: _("ble.opt_export", "Export") }, { value: "Transit", label: _("ble.opt_transit", "Transit") }]} />
                <Field label={plain("ble.lbl_booking_no", "Booking No")} name="bookingNo" value={form.bookingNo} onChange={(v) => updateField("bookingNo", v)} ltr />
                <Field label={plain("ble.lbl_booking_date", "Booking Date")} name="bookingDate" type="date" value={form.bookingDate} onChange={(v) => updateField("bookingDate", v)} ltr />
                <OptionMasterSelect kind="booking_company_type" lang={lang} testId="entry-booking-type" label={plain("ble.lbl_booking_company_type", "Booking Company Type")} value={form.bookingCompanyType} onChange={(v) => updateField("bookingCompanyType", v)}
                  extra={[{ value: "Shipping Line", label: _("ble.opt_shipping_line", "Shipping Line") }, { value: "Transport Company", label: _("ble.opt_transport_company", "Transport Company") }, { value: "Airline", label: _("ble.opt_airline", "Airline") }, { value: "Rail Operator", label: _("tent.carrier_rail", "Rail Operator") }]} />
              </div>
              <OptionMasterSelect kind="booking_company" lang={lang} testId="entry-booking-company" label={plain("ble.lbl_booking_company_name", "Booking Company Name")} value={form.bookingCompanyName} onChange={(v) => updateField("bookingCompanyName", v)} />
              {stepButtons(2)}
            </div>
          ) : null}

          {/* STEP 2: the transport document and its way */}
          {activeStep === 2 ? (
            <div className="space-y-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-2.5">
              <div className="grid grid-cols-2 items-end gap-2">
                {fields.filter((f) => !elsewhere.includes(f.key)).map(input)}
                <Field label={_("bler.col_status", "Status")} name="shipmentStatus" value={form.shipmentStatus} onChange={(v) => updateField("shipmentStatus", v)} asSelect
                  options={[...ENTRY_STATUSES, ...((ENTRY_STATUSES as readonly string[]).includes(form.shipmentStatus) ? [] : [form.shipmentStatus])].map((s) => ({ value: s, label: word(statusWord(s)) }))} />
                <Field label={plain("ble.lbl_issue_date", "Issue Date")} name="issueDate" type="date" value={form.issueDate} onChange={(v) => updateField("issueDate", v)} ltr />
                <Field label={plain("ble.lbl_issue_serial", "Issue Serial No")} name="issueSerial" value={form.issueSerial} onChange={(v) => updateField("issueSerial", v)} ltr />
                {mode === "sea" ? (
                  <Field label={_("ble.lbl_bl_type", "BL Type")} name="blType" value={form.blType} onChange={(v) => updateField("blType", v)} asSelect
                    options={["New BL", "Old BL", ...(form.blType === "Edit BL" ? ["Edit BL"] : [])].map((v) => ({ value: v, label: blTypeLabel(v) }))} />
                ) : null}
              </div>
              <EntryRouteFields lang={lang} way={m.way} route={route} onChange={setRoute} fromLabel={`${word(m.from.word)} *`} toLabel={`${word(m.to.word)} *`} />
              <Field label={_("ble.lbl_remarks", "Remarks")} name="carrierRemarks" value={form.carrierRemarks} onChange={(v) => updateField("carrierRemarks", v)} />
              {stepButtons(3)}
            </div>
          ) : null}

          {/* STEP 3: Goods Entry (Approved Reference Design) */}
          {activeStep === 3 ? (
            <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0a1120] p-2.5">
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                {editingIdx !== null ? `${_("ble.act_edit", "Edit")} - ${_("ble.lbl_goods", "Goods")}` : _("ble.step3_label", "3) Goods Entry")}
              </div>

              {hasContainers ? (
                <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2 dark:border-blue-900 dark:bg-blue-950/30" data-testid="goods-container">
                  <div className="grid grid-cols-2 gap-1.5">
                    <CompactField label={_("ble.gt_container_no", "Container No")} value={draftGoods.containerNo} onChange={(v) => updateDraftGoods("containerNo", v)} />
                    <CompactField label={_("ble.lbl_seal_number", "Seal Number")} value={draftGoods.sealNo} onChange={(v) => updateDraftGoods("sealNo", v)} />
                    <OptionMasterSelect kind="container_type" lang={lang} testId="goods-container-type" label={_("ble.lbl_container_type", "Container Type")} value={draftGoods.containerType} onChange={(v) => updateDraftGoods("containerType", v)} />
                    <OptionMasterSelect kind="container_size" lang={lang} testId="goods-container-size" label={_("tent.container_size", "Container Size")} value={draftGoods.containerSize} onChange={(v) => updateDraftGoods("containerSize", v)} />
                  </div>
                </div>
              ) : null}

              {/* Goods Picker */}
              <div>
                <GoodsPicker
                  label={_("ble.lbl_goods", "Goods *")}
                  value={draftGoods.goodsId}
                  variationValue={draftGoods.goodsVariationId}
                  onSelect={(v: GoodsPickerValue) => {
                    setDraftGoods((curr) => ({
                      ...curr,
                      goodsId: v.goodsId,
                      goodsVariationId: v.goodsVariationId || "",
                      goodsChsCode: v.goodsChsCode || "",
                      goodsName: v.goodsName,
                      goodsBrand: v.brand || curr.goodsBrand,
                      goodsSize: v.size || curr.goodsSize,
                      goodsOriginCountryId: v.originCountryId || "",
                      hsCode: v.goodsChsCode || curr.hsCode
                    }));
                  }}
                />
              </div>

              {draftGoods.goodsName && !draftGoods.goodsId ? <p className="m-0 text-xs font-bold text-slate-900 dark:text-slate-100" data-testid="goods-name">{draftGoods.goodsName}</p> : null}

              {/* Size & Brand */}
              <div className="grid grid-cols-2 gap-1.5">
                <CompactField
                  label={_("ble.lbl_size", "Size")}
                  value={draftGoods.goodsSize}
                  onChange={(v) => updateDraftGoods("goodsSize", v)}
                />
                <CompactField
                  label={_("ble.lbl_brand", "Brand")}
                  value={draftGoods.goodsBrand}
                  onChange={(v) => updateDraftGoods("goodsBrand", v)}
                />
              </div>

              {/* Origin & HS Code */}
              <div className="grid grid-cols-2 gap-1.5">
                <CompactField
                  label={_("ble.lbl_origin", "Origin")}
                  value={draftGoods.goodsOrigin}
                  onChange={(v) => updateDraftGoods("goodsOrigin", v)}
                />
                <CompactField
                  label={_("ble.lbl_hs_code", "HS Code (auto)")}
                  value={draftGoods.hsCode}
                  onChange={(v) => updateDraftGoods("hsCode", v)}
                />
              </div>

              {/* Allot Name & W.Acc */}
              <div className="grid grid-cols-2 gap-1.5">
                <CompactField
                  label={_("ble.lbl_allot_name", "Allot Name")}
                  value={draftGoods.allotName}
                  onChange={(v) => updateDraftGoods("allotName", v)}
                />
                <div className="space-y-0.5">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {_("ble.lbl_w_acc", "W.Acc")}
                  </Label>
                  <select
                    value={draftGoods.wAccId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const led = ledgers.find((l) => l.id === id);
                      setDraftGoods((curr) => ({
                        ...curr,
                        wAccId: id,
                        wAcc: led ? `${led.code || ""} ${led.name || ""}`.trim() : ""
                      }));
                    }}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 outline-none focus:border-cyan-500"
                  >
                    <option value="">{_("tent.choose", "Choose...")}</option>
                    {ledgers.map((led) => (
                      <option key={led.id} value={led.id}>
                        {led.code ? `${led.code} - ` : ""}{led.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <WarehousePicker value={draftGoods.warehouseId} label={_("ble.lbl_warehouse", "Warehouse")} placeholder={draftGoods.warehouse || undefined} createButtonPlacement="inside"
                onValueChange={(id) => setDraftGoods((curr) => ({ ...curr, warehouseId: id, warehouse: id ? curr.warehouse : "" }))}
                onSelectRecord={(w) => setDraftGoods((curr) => ({ ...curr, warehouseId: w?.id ?? "", warehouse: w?.warehouse_name ?? "" }))} />

              {/* Qty Name & Quantity No */}
              <div className="grid grid-cols-2 items-end gap-1.5">
                <OptionMasterSelect kind="quantity_name" lang={lang} testId="goods-qty-name" label={_("ble.lbl_qty_name", "Qty Name")} value={draftGoods.qtyName} onChange={(v) => updateDraftGoods("qtyName", v)} />
                <CompactField
                  label={_("ble.lbl_qty_no", "Quantity No")}
                  type="number"
                  value={draftGoods.qtyNo}
                  onChange={(v) => updateDraftGoods("qtyNo", v)}
                />
              </div>

              {/* Quantity KGS & Empty KGS */}
              <div className="grid grid-cols-2 gap-1.5">
                <CompactField
                  label={_("tent.kg_per_unit", "KG per Unit")}
                  type="number"
                  value={draftGoods.qtyKgs}
                  onChange={(v) => updateDraftGoods("qtyKgs", v)}
                />
                <CompactField
                  label={_("ble.lbl_empty_per_bag", "Empty KGS")}
                  type="number"
                  value={draftGoods.emptyPerBag}
                  onChange={(v) => updateDraftGoods("emptyPerBag", v)}
                />
              </div>

              {/* Price Type & Divide Type */}
              <div className="grid grid-cols-2 items-end gap-1.5">
                <OptionMasterSelect kind="price_type" lang={lang} testId="goods-price-type" label={_("ble.lbl_price_type", "Price Type")} value={draftGoods.priceType} onChange={(v) => updateDraftGoods("priceType", v)} />
                <OptionMasterSelect kind="divide_type" lang={lang} testId="goods-divide-type" label={_("ble.lbl_divide_type", "Divide Type")} value={draftGoods.divideType} onChange={(v, o) => setDraftGoods((curr) => ({ ...curr, divideType: v, divideKg: o?.kgPerUnit ?? null }))} />
              </div>

              {/* Currency 1, Rate 1, OP */}
              <div className="grid grid-cols-[1fr_1fr_48px] gap-1.5">
                <div className="space-y-0.5">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {_("ble.lbl_currency_1", "Currency 1")}
                  </Label>
                  <select
                    value={draftGoods.currency1}
                    onChange={(e) => updateDraftGoods("currency1", e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 outline-none focus:border-cyan-500"
                  >
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <CompactField
                  label={_("ble.lbl_rate_1", "Rate 1")}
                  type="number"
                  value={draftGoods.rate1}
                  onChange={(v) => updateDraftGoods("rate1", v)}
                />
                <div className="space-y-0.5">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {_("ble.lbl_op", "OP")}
                  </Label>
                  <select
                    value={draftGoods.op}
                    onChange={(e) => updateDraftGoods("op", e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-1 text-center text-[11px] font-black text-blue-700 dark:text-cyan-400 outline-none focus:border-cyan-500"
                  >
                    <option value="*">*</option>
                    <option value="/">/</option>
                  </select>
                </div>
              </div>

              {/* Currency 2 & Rate 2 */}
              <div className="grid grid-cols-2 gap-1.5">
                <div className="space-y-0.5">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {_("ble.lbl_currency_2", "Currency 2")}
                  </Label>
                  <select
                    value={draftGoods.currency2}
                    onChange={(e) => updateDraftGoods("currency2", e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 outline-none focus:border-cyan-500"
                  >
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <CompactField
                  label={_("ble.lbl_rate_2", "Rate 2")}
                  type="number"
                  value={draftGoods.rate2}
                  onChange={(v) => updateDraftGoods("rate2", v)}
                />
              </div>

              {/* Live Calculation Summary Box (Matching reference screenshot) */}
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070d18] p-2 text-[11px] space-y-1">
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800/80 pb-0.5">
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.total_kgs", "Total KGS")}: <b className="text-slate-800 dark:text-slate-200">{money(liveDraftCalc.totalGrossWeight)}</b></span>
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.gt_total_empty_kg", "Total Empty KG")}: <b className="text-slate-800 dark:text-slate-200">{money(liveDraftCalc.totalEmptyWeight)}</b></span>
                </div>
                <div className="flex justify-between border-b border-slate-200 dark:border-slate-800/80 pb-0.5">
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.net_weight", "Net Weight")}: <b className="text-amber-700 dark:text-amber-400 font-black">{money(liveDraftCalc.netWeight)}</b></span>
                  <span className="text-slate-600 dark:text-slate-400">{_("tent.tons", "Tons")}: <b className="text-slate-800 dark:text-slate-200">{liveDraftCalc.tons}</b></span>
                </div>
                <div className="pt-0.5 text-end">
                  <span className="text-slate-600 dark:text-slate-400 font-bold me-1">{_("ble.lbl_final_amount", "Final Amount")}:</span>
                  <b className="text-blue-700 dark:text-cyan-400 font-black text-xs">{money(liveDraftCalc.finalAmount)} {draftGoods.currency2}</b>
                </div>
              </div>

              {errorMessage ? (
                <div className="rounded bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 p-1.5 text-[11px] font-bold text-rose-900 dark:text-rose-200">
                  {errorMessage}
                </div>
              ) : null}

              {/* Action Buttons: Quality Report & Submit */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  className="h-8 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition"
                  onClick={() => {
                    const tempItem: BlGoodsItem = {
                      id: "temp",
                      goodsName: draftGoods.goodsName || "—",
                      goodsSize: draftGoods.goodsSize,
                      goodsBrand: draftGoods.goodsBrand,
                      goodsOrigin: draftGoods.goodsOrigin,
                      hsCode: draftGoods.hsCode,
                      allotName: draftGoods.allotName,
                      warehouse: draftGoods.warehouse,
                      wAcc: draftGoods.wAcc,
                      qtyName: draftGoods.qtyName,
                      qtyNo: Number(draftGoods.qtyNo) || 0,
                      qtyKgs: Number(draftGoods.qtyKgs) || 0,
                      totalGrossWeight: liveDraftCalc.totalGrossWeight,
                      emptyPerBag: Number(draftGoods.emptyPerBag) || 0,
                      totalEmptyWeight: liveDraftCalc.totalEmptyWeight,
                      netWeight: liveDraftCalc.netWeight,
                      priceType: draftGoods.priceType,
                      divideType: draftGoods.divideType,
                      currency1: draftGoods.currency1,
                      rate1: Number(draftGoods.rate1) || 0,
                      op: draftGoods.op,
                      currency2: draftGoods.currency2,
                      rate2: Number(draftGoods.rate2) || 0,
                      primaryAmount: liveDraftCalc.primaryAmount,
                      finalAmount: liveDraftCalc.finalAmount,
                      qualityReportStatus: draftGoods.qualityReportStatus
                    };
                    setQualityModalItem(tempItem);
                  }}
                >
                  {_("ble.btn_quality_report", "Quality Report")}
                </button>
                <button
                  type="button"
                  className="h-8 rounded bg-blue-600 hover:bg-blue-500 text-[11px] font-black text-white shadow-md shadow-blue-900 transition"
                  data-testid="goods-submit"
                  onClick={() => void handleSubmitGoodsItem()}
                >
                  {editingIdx !== null ? _("tent.update_line", "Save this line") : _("tent.add_line", "Add to the list")}
                </button>
              </div>
              {editingIdx !== null ? <button type="button" data-testid="goods-cancel" className="w-full text-center text-[11px] font-bold text-slate-600 underline dark:text-slate-400" onClick={() => { setEditingIdx(null); setDraftGoods(emptyDraftGoods); setErrorMessage(""); }}>{_("tent.leave_line", "Leave this line as it was")}</button> : null}
              {stepButtons(mode === "road" ? 4 : null)}
            </div>
          ) : null}
          {activeStep === 4 && mode === "road" ? <div className="space-y-2.5"><BiltyFields lang={lang} value={bilty} onChange={setBilty} form={paper} goods={goodsItems} />{stepButtons(null)}</div> : null}
        </div>
        )}

        {/* Right Section: the entry as it stands + its goods */}
        <div className="space-y-3 min-w-0">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1424] p-3 space-y-2.5 shadow-md" data-testid="entry-report">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-2">
              <div className="flex items-center gap-2">
                <div className="h-4 w-1 rounded bg-cyan-400" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">{word(m.formTitle)}</span>
              </div>
              {readOnly ? null : (
                <Button type="button" size="sm" variant="outline" className="h-7 border-blue-300 dark:border-blue-600/70 bg-blue-50 dark:bg-blue-950/40 text-[11px] font-extrabold text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 hover:text-slate-900 dark:hover:text-white" onClick={handleClearEntry}>
                  {_("tent.clear_entry", "Clear Entry")}
                </Button>
              )}
            </div>
            <EntryRouteStrip lang={lang} route={route} />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {facts.map((c) => (
                <div key={c.title} className={cn("rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080e1a] p-2 space-y-1 text-[11px]", c.rows.length === 1 && "lg:col-span-2")}>
                  <div className={cn("border-b border-slate-200 dark:border-slate-800 pb-0.5 text-[11px] font-black uppercase tracking-wider", c.tone)}>{c.title}</div>
                  {c.rows.map(([k, v, ltr], i) => (
                    <div key={k || i} className="flex justify-between gap-3 border-b border-dotted border-slate-200 dark:border-slate-800 pb-0.5 last:border-0">
                      {k ? <span className="shrink-0 font-bold text-slate-600 dark:text-slate-400">{k}</span> : null}
                      <span dir={ltr ? "ltr" : undefined} className={cn("min-w-0 break-words font-bold text-slate-800 dark:text-slate-200", k && "text-end")}>{v || "—"}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Panel: GOODS CONTAINER REPORT (19 Columns Live Table) */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1424] p-3 space-y-2.5 shadow-md">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-2">
              <div className="flex items-center gap-2">
                <div className="h-4 w-1 rounded bg-amber-400" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  {_("tent.goods", "Goods")}
                </span>
              </div>
              {readOnly ? null : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 text-[11px] font-extrabold text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 hover:text-slate-900 dark:hover:text-white"
                onClick={handleClearAllGoods}
              >
                {_("ble.btn_clear_all", "Clear All Data")}
              </Button>
              )}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[760px] text-[11px]" data-testid="entry-goods">
                <thead className="bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    {([
                      ["#"], ...(hasContainers ? [[_("ble.gt_container_no", "Container No"), _("ble.lbl_seal_number", "Seal Number")], [_("ble.lbl_container_type", "Container Type"), _("tent.container_size", "Container Size")]] : []),
                      [_("ble.gt_good_name", "Good Name"), [_("ble.lbl_brand", "Brand"), _("ble.lbl_size", "Size"), _("ble.lbl_origin", "Origin")].join(", ")], [_("ble.lbl_allot_name", "Allot Name"), _("ble.lbl_warehouse", "Warehouse")],
                      [_("ble.gt_qty_no", "Qty No"), _("ble.lbl_qty_name", "Qty Name")], [_("ble.gt_total_gross_kg", "Total Gross KG"), _("ble.lbl_empty_per_bag", "Empty KGS")], [_("ble.gt_net_weight_kg", "Net Weight KG")],
                      [_("ble.lbl_rate_1", "Rate 1"), [_("ble.lbl_price_type", "Price Type"), _("ble.lbl_divide_type", "Divide Type")].join(", ")], [_("ble.lbl_final_amount", "Final Amount")], [""]
                    ] as string[][]).map(([top, sub], i, all) => (
                      <th key={i} scope="col" className={cn("px-1.5 py-2 align-top font-bold", i >= all.length - 6 && i < all.length - 1 ? "text-end" : "text-start")}>{top}{sub ? <span className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400">{sub}</span> : null}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-[#080e19]">
                  {goodsItems.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-3 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                        {_("tent.no_goods_yet", "No goods in this entry yet. Write them in step 3 and press Add to the list.")}
                      </td>
                    </tr>
                  ) : (
                    goodsItems.map((item, idx) => (
                      <tr key={item.id} data-testid="goods-line" title={readOnly ? undefined : _("tent.click_line", "Click to change this line")} onClick={readOnly ? undefined : (e) => { if (!(e.target as HTMLElement).closest("button")) handleEditItem(idx); }}
                        className={cn("align-top text-slate-900 transition dark:text-slate-100", !readOnly && "cursor-pointer", editingIdx === idx ? "bg-amber-50 dark:bg-amber-950/40" : "hover:bg-blue-50/60 dark:hover:bg-slate-800/40")}>
                        <td className="px-1.5 py-2 font-mono text-slate-600 dark:text-slate-400">{idx + 1}</td>
                        {hasContainers ? <>
                          <td className="px-1.5 py-2"><bdi dir="ltr" className="block whitespace-nowrap font-mono font-bold text-blue-800 dark:text-blue-300">{item.containerNo || "—"}</bdi><bdi dir="ltr" className={sub}>{item.sealNo || "—"}</bdi></td>
                          <td className="px-1.5 py-2"><b>{item.containerType || "—"}</b><span className={sub}>{item.containerSize || "—"}</span></td>
                        </> : null}
                        <td className="px-1.5 py-2"><b className="break-words">{item.goodsName}</b><span className={sub}>{[item.goodsBrand, item.goodsSize, item.goodsOrigin].filter(Boolean).join(", ")}</span>{item.hsCode ? <span className={sub}>HS <bdi dir="ltr" className="font-mono">{item.hsCode}</bdi></span> : null}</td>
                        <td className="px-1.5 py-2">{item.allotName || "—"}<span className={sub}>{item.warehouse || "—"}</span></td>
                        <td className={num}><b>{Number(item.qtyNo).toLocaleString("en-US")}</b><span className={sub}>{item.qtyName}</span></td>
                        <td className={num}>{money(item.totalGrossWeight)}<span className={sub}>{money(item.totalEmptyWeight)}</span></td>
                        <td className={cn(num, "font-bold")}>{money(item.netWeight)}</td>
                        <td className={num}>{money(item.rate1)} {item.currency1}<span className={sub}>{item.priceType}, {item.divideType}</span></td>
                        <td className={cn(num, "font-bold text-blue-800 dark:text-blue-300")}>{money(item.finalAmount)} {item.currency2}</td>
                        <td className="px-2 py-2 text-center relative">
                          <button
                            type="button"
                            className="rounded p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                            onClick={() => setActiveRowMenuIdx((curr) => (curr === idx ? null : idx))}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {activeRowMenuIdx === idx ? (
                            <div className="absolute end-2 top-8 z-30 w-44 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] py-1 text-start text-xs shadow-2xl">
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                onClick={() => {
                                  setViewDetailsItem(item);
                                  setActiveRowMenuIdx(null);
                                }}
                              >
                                <Eye className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" />
                                {_("ble.act_view", "View")}
                              </button>
                              {readOnly ? null : (<>
                              <button
                                type="button"
                                data-testid="goods-copy"
                                className="flex w-full items-center gap-2 px-3 py-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                onClick={() => { handleEditItem(idx, true); setActiveRowMenuIdx(null); }}
                              >
                                <Copy className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                                {_("tent.copy_line", "Same goods again")}
                              </button>
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-1.5 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                onClick={() => handleEditItem(idx)}
                              >
                                <Edit2 className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                                {_("ble.act_edit", "Edit")}
                              </button>
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-1.5 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60"
                                onClick={() => handleDeleteItem(idx)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" />
                                {_("ble.act_delete", "Delete")}
                              </button>
                              </>)}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Bar: Matching approved reference screenshot */}
            <div className="flex flex-wrap items-center justify-end gap-6 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#09101c] p-2.5 text-right">
              <div>
                <span className="block text-[11px] font-black uppercase text-slate-600 dark:text-slate-500">
                  {_("ble.total_kgs", "TOTAL KGS")}
                </span>
                <b className="text-sm font-black text-slate-900 dark:text-slate-100">{money(grandTotals.totalKgs)}</b>
              </div>
              <div>
                <span className="block text-[11px] font-black uppercase text-slate-600 dark:text-slate-500">
                  {_("ble.net_weight", "NET WEIGHT")}
                </span>
                <b className="text-sm font-black text-amber-700 dark:text-amber-400">{money(grandTotals.netWeight)}</b>
              </div>
              <div className="pl-4">
                <span className="block text-[11px] font-black uppercase text-blue-600 dark:text-cyan-500">
                  {_("ble.lbl_grand_final_amount", "GRAND FINAL AMOUNT")}
                </span>
                <b className="text-lg md:text-xl font-black text-blue-700 dark:text-cyan-400">
                  {money(grandTotals.finalAmount)} <span className="text-xs font-bold text-blue-800 dark:text-cyan-300">{grandTotals.currency}</span>
                </b>
              </div>
            </div>
          </div>
        </div>
      </div>

      {handover && record?.id ? (
        <TaskHandoverModal open onClose={() => setHandover(false)} lang={lang} domain="shipping" orderReference={form.blNumber} sourceTable="shipping_bl_records" sourceId={record.id}
          targetUrl={`${m.href}?entry=${record.id}`} currentStage={word(m.formTitle)} defaultTask={_("tent.task_continue", "Continue this entry")} customerPartyName={form.customerName || form.importer || null}
          sourceCountryId={record.country_id ?? null} sourceCountryBranchId={record.country_branch_id ?? null} sourceCityBranchId={record.city_branch_id ?? null} onlyCityBranchId={record.city_branch_id ?? null}
          onSuccess={() => setNote(_("tent.sent", "Sent. The user finds it in the Transfer & Handover Center."))} />
      ) : null}

      {/* Quality Report Modal */}
      {qualityModalItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-3 sm:p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full overflow-y-auto max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] p-4 text-slate-900 dark:text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <FileCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-sm font-black uppercase tracking-wide">
                  {_("ble.btn_quality_report", "Quality Report")}
                </h3>
              </div>
              <button
                type="button"
                className="rounded p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                onClick={() => setQualityModalItem(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 py-3 text-xs">
              <div className="rounded bg-blue-50 dark:bg-slate-900/80 p-2.5 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.gt_good_name", "Good Name")}</span>
                  <b className="text-blue-700 dark:text-cyan-400">{qualityModalItem.goodsName}</b>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.lbl_origin", "Origin")} / {_("ble.lbl_brand", "Brand")}</span>
                  <span>{qualityModalItem.goodsOrigin || "—"} / {qualityModalItem.goodsBrand || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{_("ble.lbl_allot_name", "Allot Name")}</span>
                  <span className="font-mono">{qualityModalItem.allotName || "—"}</span>
                </div>
              </div>

              {/* No inspection readings are captured on this form yet: show that honestly instead of sample figures. */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {([
                  ["ble.q_moisture", "Moisture %"],
                  ["ble.q_purity", "Purity Grade"],
                  ["ble.q_defect", "Defect Tolerance"]
                ] as const).map(([key, fallback]) => (
                  <div key={key} className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080e1a] p-2">
                    <div className="text-[11px] uppercase text-slate-600 dark:text-slate-500">{_(key, fallback)}</div>
                    <div className="text-sm font-black text-slate-600 dark:text-slate-400">{_("ble.q_not_recorded", "Not recorded")}</div>
                  </div>
                ))}
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080e1a] p-2">
                  <div className="text-[11px] uppercase text-slate-600 dark:text-slate-500">{_("ble.q_inspection_status", "Inspection Status")}</div>
                  {/* "Passed" on older lines was written automatically (the form never had an inspection input), so it is not a result */}
                  {qualityModalItem.qualityReportStatus && qualityModalItem.qualityReportStatus !== "Passed" ? (
                    <div className="text-sm font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {qualityModalItem.qualityReportStatus}
                    </div>
                  ) : (
                    <div className="text-sm font-black text-slate-600 dark:text-slate-400">{_("ble.q_not_inspected", "Not inspected")}</div>
                  )}
                </div>
              </div>
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-end">
              <Button type="button" size="sm" className="bg-blue-600 text-white" onClick={() => setQualityModalItem(null)}>
                {_("common.close", "Close")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* View Item Details Modal */}
      {viewDetailsItem ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-3 sm:p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full overflow-y-auto max-w-lg rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] p-4 text-slate-900 dark:text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Eye className="h-5 w-5 text-blue-700 dark:text-cyan-400" />
                <h3 className="text-sm font-black uppercase tracking-wide">
                  {_("ble.act_view", "View")} {_("ble.lbl_goods", "Goods")} - {viewDetailsItem.goodsName}
                </h3>
              </div>
              <button
                type="button"
                className="rounded p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                onClick={() => setViewDetailsItem(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 py-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.gt_good_name", "Good Name")}</span>
                  <b className="text-blue-700 dark:text-cyan-400">{viewDetailsItem.goodsName}</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.lbl_warehouse", "Warehouse")}</span>
                  <b className="text-blue-700 dark:text-blue-400">{viewDetailsItem.warehouse || "—"}</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.lbl_size", "Size")} / {_("ble.lbl_brand", "Brand")}</span>
                  <b>{viewDetailsItem.goodsSize || "—"} / {viewDetailsItem.goodsBrand || "—"}</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.lbl_origin", "Origin")} / {_("ble.lbl_hs_code", "HS Code")}</span>
                  <b>{viewDetailsItem.goodsOrigin || "—"} / {viewDetailsItem.hsCode || "—"}</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.lbl_qty_no", "Quantity No")} / {_("ble.total_kgs", "Total KGS")}</span>
                  <b>{viewDetailsItem.qtyNo} {viewDetailsItem.qtyName} ({money(viewDetailsItem.totalGrossWeight)} KG)</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.gt_total_empty_kg", "Total Empty KG")} / {_("ble.net_weight", "Net Weight")}</span>
                  <b><span className="text-rose-700 dark:text-rose-400">{money(viewDetailsItem.totalEmptyWeight)}</span> / <span className="text-amber-700 dark:text-amber-400">{money(viewDetailsItem.netWeight)} KG</span></b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.d_price_divide", "Price & Divide Basis")}</span>
                  <b>{viewDetailsItem.priceType} | {viewDetailsItem.divideType}</b>
                </div>
                <div className="p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded">
                  <span className="text-slate-600 dark:text-slate-400 text-[11px] block">{_("ble.d_rates_conversion", "Rates & Conversion")}</span>
                  <b dir="ltr">{viewDetailsItem.currency1} {money(viewDetailsItem.rate1)} {viewDetailsItem.op} {viewDetailsItem.currency2} {money(viewDetailsItem.rate2)}</b>
                </div>
              </div>
              <div className="p-3 bg-blue-50 dark:bg-cyan-950/40 border border-blue-300 dark:border-cyan-800 rounded text-end">
                <span className="text-[11px] text-blue-800 dark:text-cyan-300 font-bold uppercase block">{_("form.final_amount", "Final Amount")}</span>
                <span className="text-lg font-black text-blue-700 dark:text-cyan-400">{money(viewDetailsItem.finalAmount)} {viewDetailsItem.currency2}</span>
              </div>
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-end">
              <Button type="button" size="sm" className="bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white" onClick={() => setViewDetailsItem(null)}>
                {_("common.close", "Close")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CompactField({
  label,
  value,
  onChange,
  type = "text",
  placeholder
}: {
  label: string;
  value: string;
  type?: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-0.5">
      <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</Label>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 placeholder:text-slate-500 dark:placeholder:text-slate-600 focus-visible:ring-1 focus-visible:ring-cyan-500"
      />
    </div>
  );
}

function Field({
  label,
  name,
  value,
  onChange,
  type = "text",
  placeholder,
  asSelect = false,
  ltr = false,
  list,
  options = []
}: {
  label: string;
  name: string;
  value: string;
  type?: string;
  placeholder?: string;
  asSelect?: boolean;
  /** numbers and codes read left to right in every language */
  ltr?: boolean;
  /** names offered while writing; another name may still be written */
  list?: string[];
  options?: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = `entry-${name}`;
  return (
    <div className="space-y-0.5 min-w-0">
      <Label htmlFor={id} className="text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</Label>
      {asSelect ? (
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 focus:border-cyan-500"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id={id}
          type={type}
          min={type === "number" ? 0 : undefined}
          step={type === "number" ? "any" : undefined}
          dir={ltr && value ? "ltr" : undefined}
          list={list ? `${id}-names` : undefined}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 rounded-lg border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1627] px-2 text-[11px] text-slate-800 dark:text-slate-200 placeholder:text-slate-500 focus-visible:ring-1 focus-visible:ring-cyan-500"
        />
      )}
      {list ? <datalist id={`${id}-names`}>{list.map((n) => <option key={n} value={n} />)}</datalist> : null}
    </div>
  );
}
