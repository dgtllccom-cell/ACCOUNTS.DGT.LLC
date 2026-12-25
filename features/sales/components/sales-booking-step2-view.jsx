"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { basisDivisor, billedQty } from "@/lib/sales/local-sale-line";
import { AlertTriangle, Calculator, FileText, Layers, Package, Plus, Search } from "lucide-react";
import { createPortal } from "react-dom";
import { convertedSalesAmount, getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { t as tUi } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { SalesStockPanel } from "./sales-stock-panel";
import { SbkCard, SbkField, SbkFrame, SbkPanelTitle, SbkReportBox, SbkRightSide, SbkSection, SbkSelect, SbkStepNav, sbkInput } from "./sales-booking-shell";
import { SbkNumberPick, SbkUnitSelect, rememberNumber } from "./sales-booking-options";

// Stock sources a sale can take goods from (the same groups as the Select Stock panel, /api/erp/sales/available-lots):
//   warehouse = Goods Transfer Journal lots + warehouse balances (Receiving / Confirm Stock) + Local Purchase
//   booking   = Purchase Booking lines not yet loaded
//   export    = Loading Booking goods on the way (in transit) + endorsed stock
const stockGroupLabel = (lang, id) => id === "endorse" ? tUi(lang, "ppe.kind_endorsement", "Endorsement") : tUi(lang, `sales.stk_source_${id}`, id);

const STOCK_GROUPS = [
  { id: "warehouse", sources: ["warehouse_all"] },
  { id: "booking", sources: ["booking"] },
  { id: "export", sources: ["export_all"] },
  { id: "endorse", sources: ["endorse"] },
  { id: "journal", sources: ["journal"] }
];

export function SalesBookingStep2({
  form,
  setForm,
  goodsEntries = [],
  setGoodsEntries,
  lang = "en",
  onNext,
  onBack,
  onSaveDraft,
  stepHeader,
  busy = false,
  isLocalSale = false
}) {
  const [pickerGroup, setPickerGroup] = useState(null);
  const [stockGroup, setStockGroup] = useState(() => (STOCK_GROUPS.some((group) => group.id === form.stockGroup) ? form.stockGroup : "warehouse"));
  const [groupLots, setGroupLots] = useState({}); // { [group]: { status: "loading" | "ok" | "error", lots: [] } }
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [stockError, setStockError] = useState("");
  const [editingIndex, setEditingIndex] = useState(null);

  // Active item inputs in form
  const productName = form.goodsName || "";
  const hsCode = form.hsCode || "";
  const itemId = form.stockLotNo || form.allotName || "";
  const brand = form.brand || "";
  const size = form.size || "";
  const grade = form.grade || "";
  const quality = form.qualityReport || "";
  const qtyName = form.qtyName || "";
  const qtyNo = Number(form.qtyNo || 0);
  const qtyKgs = Number(form.qtyKgs) || 0;
  const emptyKgs = Number(form.emptyKgs) || 0;
  // KG per unit × quantity; four decimals, so a weight typed for the whole line comes back exactly as typed
  const kg4 = (value) => Math.round(value * 10000) / 10000;
  const calculatedGross = kg4(qtyNo * qtyKgs);
  const calculatedNet = Math.max(0, kg4(qtyNo * qtyKgs - qtyNo * emptyKgs));
  // the weight one unit has by itself (from the lot or the chosen unit), before a total was typed over it
  const unitGross = Number(form.unitGrossKgs) || qtyKgs, unitEmpty = form.unitGrossKgs ? Number(form.unitEmptyKgs) || 0 : emptyKgs;
  const autoNet = Math.max(0, kg4(qtyNo * (unitGross - unitEmpty)));
  const setQuantity = (value) => setForm((p) => ({ ...p, qtyNo: value, ...(Number(p.unitGrossKgs) > 0 ? { qtyKgs: p.unitGrossKgs, emptyKgs: p.unitEmptyKgs || 0 } : {}) }));
  // a net weight for the whole line: spread over the units, the packing (gross − net) of a unit stays as it is
  const setNetWeight = (value) => setForm((p) => {
    const count = Number(p.qtyNo) || 0;
    if (!(count > 0)) return p;
    const empty = Number(p.emptyKgs) || 0;
    return { ...p, unitGrossKgs: Number(p.unitGrossKgs) || Number(p.qtyKgs) || 0, unitEmptyKgs: Number(p.unitGrossKgs) > 0 ? p.unitEmptyKgs || 0 : empty, qtyKgs: value / count + empty };
  });
  const setUnit = (unit) => setForm((p) => ({ ...p, qtyName: unit.name,
    ...(unit.netKg > 0 ? { qtyKgs: unit.grossKg, emptyKgs: kg4(unit.grossKg - unit.netKg), unitGrossKgs: unit.grossKg, unitEmptyKgs: kg4(unit.grossKg - unit.netKg) } : {}) }));
  const unitPrice = Number(form.coursePrice || 0);
  const freightIca = Number(form.freightIca || 0);
  // Price per unit (bag / carton…), per KG, per Ton or per a custom KG pack: total net KG ÷ that KG = the divided total.
  const priceBasis = form.priceBasis || "unit";
  const divisor = Number(form.divideKgs || 0);
  const billed = billedQty({ qty: qtyNo, netKg: calculatedNet, priceBasis, divisor });
  const itemType = form.itemType || "";
  const stackWeight = form.stackWeight || "";
  const packType = form.packType || "";
  const totalBoxes = Number(form.totalBoxes || 0);
  const availableQty = Number(form.lotAvailableQty || 0);
  const selectedLotRef = form.stockLotNo || "";
  const currencies = getBookingCurrencies(form);

  // Validate stock: check if quantity exceeds available balance
  const isOverStock = selectedLotRef && availableQty > 0 && qtyNo > availableQty;

  // Real stock records of one source group (loaded once per group; no demo rows)
  const loadGroup = useCallback(async (group) => {
    const def = STOCK_GROUPS.find((g) => g.id === group);
    if (!def) return;
    setGroupLots((p) => ({ ...p, [group]: { status: "loading", lots: [] } }));
    try {
      const results = await Promise.all(
        def.sources.map(async (src) => {
          const qs = new URLSearchParams({ source: src, limit: "300", lang });
          const res = await fetch(`/api/erp/sales/available-lots?${qs.toString()}`, { credentials: "same-origin" });
          const json = await res.json().catch(() => null);
          if (!res.ok) throw new Error("load failed");
          return json?.data?.lots ?? [];
        })
      );
      setGroupLots((p) => ({ ...p, [group]: { status: "ok", lots: results.flat() } }));
    } catch {
      setGroupLots((p) => ({ ...p, [group]: { status: "error", lots: [] } }));
    }
  }, [lang]);

  useEffect(() => {
    if (!groupLots[stockGroup]) void loadGroup(stockGroup);
  }, [stockGroup, groupLots, loadGroup]);

  const groupState = groupLots[stockGroup] || { status: "loading", lots: [] };
  const suggestions = useMemo(() => {
    const q = productName.trim().toLowerCase();
    const lots = groupState.lots || [];
    const hits = q
      ? lots.filter((l) => [l.goodsName, l.lotNo, l.stockRef, l.brand, l.origin, l.hsCode, l.warehouseName].filter(Boolean).join(" ").toLowerCase().includes(q))
      : lots;
    return hits.slice(0, 30);
  }, [groupState, productName]);

  const openStock = (group) => {
    setSuggestOpen(false);
    setPickerGroup(group);
  };

  // Fill the goods entry from the chosen stock record (AvailableLot from /api/erp/sales/available-lots)
  const handleStockSelected = (lot, group = stockGroup) => {
    if (!lot) return;
    const remaining = Number(lot.remainingQty ?? lot.availableQty ?? 0);
    setForm((prev) => ({
      ...prev,
      stockGroup: group,
      // A Local Sale stays local. On the Sales Booking page a managed lot ("lot") is sold as an export booking — with the
      // default saleMode "local" it would be classed as a Local Sale (lib/sales/local-sales-source.ts) and lose its route.
      saleSource: lot.source || group,
      ...(!isLocalSale && lot.source === "lot" ? { saleMode: "export" } : {}),
      goodsId: lot.goodsId || "",
      goodsName: lot.goodsName || "",
      hsCode: lot.hsCode || "",
      stockLotNo: lot.lotNo || "",
      allotName: lot.lotNo || "",
      selectedLotId: lot.id || "",
      journalTransferId: lot.source === "journal" ? (lot.id || "") : "",
      stockSource: lot.source || group,
      managedLotId: lot.lotId || "",
      managedWarehouseId: lot.warehouseId || "",
      managedRack: lot.rackBin || "",
      managedLabel: lot.placeLabel || "",
      lotRef: lot.lotRef || lot.stockRef || "",
      lotPurchaseId: lot.purchaseId || "",
      lotPurchaseAccountName: lot.purchaseAccountName || "",
      lotPurchaseAccountNo: lot.purchaseAccountNo || "",
      lotUnitCost: Number(lot.landedUnitCost ?? lot.unitCost ?? 0),
      lotCostCurrency: lot.costCurrency || lot.currencyType || "",
      brand: lot.brand || "",
      size: lot.size || "",
      origin: lot.origin || "",
      qtyName: lot.qtyName || prev.qtyName || "",
      qtyKgs: Number(lot.qtyKgs || 0),
      emptyKgs: Number(lot.emptyKgs || 0),
      unitGrossKgs: Number(lot.qtyKgs || 0),
      unitEmptyKgs: Number(lot.emptyKgs || 0),
      qtyNo: prev.qtyNo > 0 && prev.qtyNo <= remaining ? prev.qtyNo : 0,
      warehouseId: lot.warehouseId || "",
      warehouseName: lot.warehouseName || lot.location || "",
      lotAvailableQty: remaining
    }));
    setSuggestOpen(false);
    setStockError("");
  };

  // Add or update item in Goods Entries table
  const handleAddOrUpdateItem = () => {
    if (!productName.trim()) {
      setStockError(tUi(lang, "sales.s2_err_pick_item", "Select a stock source, then search and pick the item."));
      return;
    }
    if (!(qtyNo > 0)) {
      setStockError(tUi(lang, "sales.s2_err_qty", "Enter the quantity."));
      return;
    }
    if (isOverStock) {
      setStockError(tUi(lang, "sales.stk_err_over", "Quantity exceeds the remaining stock of this lot."));
      return;
    }
    // the same stock lot may appear only once in the table (edit that line instead of adding it again)
    const sameLot = selectedLotRef
      ? goodsEntries.findIndex((it, i) => i !== editingIndex && (it.lotNo || "") === selectedLotRef)
      : goodsEntries.findIndex((it, i) => i !== editingIndex && !it.lotNo && String(it.goodsName || "").trim().toLowerCase() === productName.trim().toLowerCase());
    if (sameLot >= 0) {
      setStockError(tUi(lang, "sales.s2_err_duplicate", "This item is already in the table. Edit that line instead of adding it again."));
      return;
    }

    if (priceBasis !== "unit" && !(billed > 0)) {
      setStockError(tUi(lang, "ls.err_basis", "Enter the net weight and the KG to divide by."));
      return;
    }
    const calculatedAmount = billed * unitPrice;
    const finalAmt = convertedSalesAmount(calculatedAmount, currencies.rate);
    if (finalAmt === null && currencies.sales && currencies.final) {
      setStockError(tUi(lang, "purchase.exchange_rate", "Exchange Rate"));
      return;
    }

    const newItem = {
      goodsId: form.goodsId || null,
      goodsName: productName,
      productName: productName,
      hsCode: hsCode,
      itemId: itemId,
      brand: brand,
      size: size,
      grade: grade,
      quality: quality,
      qtyName: qtyName,
      unit: qtyName,
      qtyNo: qtyNo,
      quantity: qtyNo,
      qtyKgs,
      emptyKgs,
      unitPrice: unitPrice,
      coursePrice: unitPrice,
      freightIca: freightIca,
      itemType: itemType,
      stackWeight: stackWeight,
      packType: packType || qtyName || "",
      totalBoxes: totalBoxes,
      priceBasis,
      divideKgs: basisDivisor(priceBasis, divisor),
      billedQty: billed,
      totalAmount: calculatedAmount,
      finalAmount: finalAmt ?? calculatedAmount,
      exchangeRate: currencies.rate.ok ? currencies.rate.rate : 1,
      op: currencies.rate.operator,
      purchaseCurrency: form.goodsPurchaseCurrency || currencies.purchase,
      currencyType: currencies.sales,
      salesCurrency: currencies.sales,
      secondaryCurrency: currencies.final,
      grossWeight: calculatedGross,
      netWeight: calculatedNet,
      origin: form.origin || "",
      lotNo: selectedLotRef,
      purchaseAccountName: selectedLotRef ? form.lotPurchaseAccountName || "" : "",
      purchaseAccountNo: selectedLotRef ? form.lotPurchaseAccountNo || "" : "",
      lotId: form.managedLotId || "",
      saleSource: form.saleSource || stockGroup,
      journalTransferId: form.journalTransferId || "",
      stockGroup,
      lotAvailableQty: availableQty,
      warehouse: form.warehouseName || "",
      warehouseId: form.warehouseId || ""
    };

    rememberNumber("qty", qtyNo);
    rememberNumber("net", calculatedNet);
    if (editingIndex !== null) {
      setGoodsEntries((prev) => {
        const copy = [...prev];
        copy[editingIndex] = newItem;
        return copy;
      });
    } else {
      setGoodsEntries((prev) => [...prev, newItem]);
    }

    clearEntry();
  };

  const clearEntry = () => {
    setEditingIndex(null);
    setSuggestOpen(false);
    setForm((p) => ({
      ...p,
      goodsId: "", goodsName: "", hsCode: "", stockLotNo: "", allotName: "", selectedLotId: "", managedLotId: "", journalTransferId: "",
      brand: "", size: "", grade: "", qualityReport: "", origin: "", qtyNo: 0, coursePrice: 0, freightIca: 0,
      qtyKgs: 0, emptyKgs: 0, unitGrossKgs: 0, unitEmptyKgs: 0, totalBoxes: 0, packType: "", itemType: "", stackWeight: "", lotAvailableQty: 0,
      warehouseId: "", warehouseName: "", goodsPurchaseCurrency: "", lotPurchaseAccountName: "", lotPurchaseAccountNo: ""
    }));
    setStockError("");
  };

  const handleEditEntry = (idx) => {
    const item = goodsEntries[idx];
    if (!item) return;
    setEditingIndex(idx);
    setForm((prev) => ({
      ...prev,
      goodsName: item.goodsName || item.productName,
      hsCode: item.hsCode,
      stockLotNo: item.itemId || item.lotNo,
      lotPurchaseAccountName: item.purchaseAccountName || "",
      lotPurchaseAccountNo: item.purchaseAccountNo || "",
      goodsPurchaseCurrency: item.purchaseCurrency || "",
      journalTransferId: item.journalTransferId || "",
      brand: item.brand,
      size: item.size,
      grade: item.grade,
      qualityReport: item.quality,
      qtyName: item.qtyName || item.unit,
      qtyNo: item.qtyNo || item.quantity,
      coursePrice: item.coursePrice || item.unitPrice,
      priceBasis: item.priceBasis || "unit",
      divideKgs: item.priceBasis === "custom" ? item.divideKgs || 0 : 0,
      freightIca: item.freightIca,
      itemType: item.itemType,
      stackWeight: item.stackWeight,
      packType: item.packType,
      totalBoxes: item.totalBoxes,
      lotAvailableQty: item.lotAvailableQty || 0,
      qtyKgs: item.qtyKgs || 0,
      emptyKgs: item.emptyKgs || 0,
      unitGrossKgs: item.qtyKgs || 0,
      unitEmptyKgs: item.emptyKgs || 0,
      origin: item.origin || "",
      warehouseName: item.warehouse || ""
    }));
  };

  const s = (key) => tUi(lang, key);
  const number = (value) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
  const onDelete = (index) => {
    setGoodsEntries((previous) => previous.filter((_, i) => i !== index));
    if (editingIndex === index) clearEntry();
    else if (editingIndex != null && editingIndex > index) setEditingIndex(editingIndex - 1);
  };

  const left = (
    <>
      <div className="flex items-center justify-between gap-2">
        <SbkPanelTitle icon={Package}>{s("sbk.panel_goods")}</SbkPanelTitle>
        {selectedLotRef && <bdi className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800">{selectedLotRef}</bdi>}
      </div>
      <SbkSection icon={Layers} tone="indigo">{s("sbk.stock_item")}</SbkSection>

      <SbkField label={s("sbk.stock")} required htmlFor="sbk-stock-source">
        <div className="flex gap-1.5" data-testid="sales-stock-source">
          <select id="sbk-stock-source" value={stockGroup}
            onChange={(event) => { const g = event.target.value; setStockGroup(g); setForm((p) => ({ ...p, stockGroup: g })); openStock(g); }}
            className={sbkInput}>
            {STOCK_GROUPS.map(({ id }) => <option key={id} value={id}>{stockGroupLabel(lang, id)}</option>)}
          </select>
          <button type="button" data-testid="sbk-open-stock" onClick={() => openStock(stockGroup)}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.open_stock")}
          </button>
        </div>
      </SbkField>

      <SbkField label={s("sbk.item_name")} required htmlFor="sbk-item-search">
        <div className="relative">
          <input id="sbk-item-search" type="text" value={productName} autoComplete="off" data-testid="sales-item-search"
            onChange={(e) => {
              const v = e.target.value;
              setForm((p) => ({ ...p, goodsName: v, stockLotNo: "", allotName: "", selectedLotId: "", managedLotId: "", lotAvailableQty: 0 }));
              setSuggestOpen(true);
            }}
            onFocus={() => setSuggestOpen(true)} onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
            placeholder={s("sbk.item_search_ph")} className={sbkInput} />
          {suggestOpen && (
            <div className="absolute start-0 top-10 z-50 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xl dark:border-slate-800 dark:bg-slate-900" data-testid="sales-item-suggestions">
              {groupState.status === "loading" ? (
                <p className="px-3 py-2 text-[11px] text-slate-500">{tUi(lang, "sales.stk_loading", "Loading stock...")}</p>
              ) : groupState.status === "error" ? (
                <p className="px-3 py-2 text-[11px] text-rose-600">{tUi(lang, "sales.stk_load_error", "Could not load stock.")}</p>
              ) : suggestions.length === 0 ? (
                <p className="px-3 py-2 text-[11px] text-slate-500">{tUi(lang, "sales.stk_empty", "No stock found.")}</p>
              ) : suggestions.map((lot, i) => (
                <button key={`${lot.source}|${lot.lotNo}|${lot.id ?? i}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => handleStockSelected(lot)}
                  className="w-full rounded-lg px-3 py-2 text-start hover:bg-blue-50 dark:hover:bg-blue-950/40">
                  <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">{lot.goodsName}</span>
                  <bdi className="block font-mono text-[10px] text-slate-500">{lot.lotNo} · {number(lot.remainingQty ?? lot.availableQty)} {lot.qtyName} · {lot.warehouseName || lot.location || ""}</bdi>
                </button>
              ))}
            </div>
          )}
        </div>
        {availableQty > 0 && selectedLotRef && (
          <p className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">{tUi(lang, "sales.stk_col_remaining", "Remaining")}: <bdi>{number(availableQty)} {qtyName}</bdi></p>
        )}
      </SbkField>

      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.hs_code")} htmlFor="sbk-hs"><input id="sbk-hs" dir="ltr" value={hsCode} placeholder={s("sbk.auto_enter")} onChange={(e) => setForm((p) => ({ ...p, hsCode: e.target.value }))} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.lot_item_id")} htmlFor="sbk-lot"><input id="sbk-lot" dir="ltr" value={itemId} readOnly placeholder={s("sbk.auto_enter")} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.brand")} htmlFor="sbk-brand"><input id="sbk-brand" value={brand} placeholder={s("sbk.enter_brand")} onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.size_spec")} htmlFor="sbk-size"><input id="sbk-size" value={size} placeholder={s("sbk.enter_size")} onChange={(e) => setForm((p) => ({ ...p, size: e.target.value }))} className={sbkInput} /></SbkField>
        <SbkField label={s("sbk.grade")} htmlFor="sbk-grade"><SbkSelect lang={lang} list="grade" id="sbk-grade" value={grade} onChange={(v) => setForm((p) => ({ ...p, grade: v }))} /></SbkField>
        <SbkField label={s("sbk.quality_status")} htmlFor="sbk-quality"><SbkSelect lang={lang} list="quality" id="sbk-quality" value={quality} onChange={(v) => setForm((p) => ({ ...p, qualityReport: v }))} /></SbkField>
      </div>

      <SbkSection icon={Calculator} tone="indigo">{s("sbk.qty_price")}</SbkSection>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.qty_per_unit")} required htmlFor="sbk-unit">
          <SbkUnitSelect lang={lang} id="sbk-unit" testId="sbk-unit" name={qtyName} netKg={unitGross - unitEmpty} onChange={setUnit} />
        </SbkField>
        <SbkField label={s("sbk.quantity_no")} required htmlFor="sbk-qty">
          <SbkNumberPick lang={lang} id="sbk-qty" name="qty" value={qtyNo} onChange={setQuantity} label={s("sbk.quantity_no")} invalid={isOverStock}
            offered={selectedLotRef && availableQty > 0 ? [{ value: availableQty, label: tUi(lang, "sales.stk_col_remaining", "Remaining") }] : []} />
        </SbkField>
        <SbkField label={s("sbk.total_net_weight")} htmlFor="sbk-net">
          <SbkNumberPick lang={lang} id="sbk-net" name="net" suffix="kg" value={calculatedNet} onChange={setNetWeight} label={s("sbk.total_net_weight")}
            disabled={!(qtyNo > 0)} offered={autoNet > 0 ? [{ value: autoNet, label: s("sbk.auto_weight") }] : []} />
        </SbkField>
        <SbkField label={s("sbk.total_gross_weight")}><input readOnly dir="ltr" value={`${number(calculatedGross)} kg`} className={sbkInput} aria-label={s("sbk.total_gross_weight")} /></SbkField>
        <SbkField label={tUi(lang, "ls.price_basis", "Price per")} htmlFor="sbk-price-basis">
          <select id="sbk-price-basis" data-testid="sbk-price-basis" value={priceBasis} onChange={(e) => setForm((p) => ({ ...p, priceBasis: e.target.value }))} className={sbkInput}>
            <option value="unit">{tUi(lang, "ls.basis_unit", "Per unit")}{qtyName ? ` (${qtyName})` : ""}</option>
            <option value="kg">{tUi(lang, "ls.basis_kg", "Per KG")}</option>
            <option value="ton">{tUi(lang, "ls.basis_ton", "Per Ton (1,000 kg)")}</option>
            <option value="custom">{tUi(lang, "ls.basis_custom", "Per custom KG")}</option>
          </select>
        </SbkField>
        <SbkField label={tUi(lang, "ls.divide_by", "Divide by (kg)")} htmlFor="sbk-divide">
          {priceBasis === "custom"
            ? <input id="sbk-divide" data-testid="sbk-divide" type="number" inputMode="decimal" min="0" step="any" dir="ltr" value={divisor || ""} placeholder="0"
                onChange={(e) => setForm((p) => ({ ...p, divideKgs: Number(e.target.value) }))} className={sbkInput} />
            : <input readOnly dir="ltr" value={priceBasis === "unit" ? "—" : String(basisDivisor(priceBasis, divisor))} className={sbkInput} aria-label={tUi(lang, "ls.divide_by", "Divide by (kg)")} />}
        </SbkField>
        <SbkField label={s("sbk.unit_price")} required htmlFor="sbk-price">
          <input id="sbk-price" data-testid="sbk-price" type="number" inputMode="decimal" step="0.01" min="0" dir="ltr" value={unitPrice || ""} placeholder="0.00"
            onChange={(e) => setForm((p) => ({ ...p, coursePrice: Number(e.target.value) }))} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.freight_ica")} htmlFor="sbk-freight">
          <input id="sbk-freight" type="number" inputMode="decimal" step="0.01" min="0" dir="ltr" value={freightIca || ""} placeholder="0.00"
            onChange={(e) => setForm((p) => ({ ...p, freightIca: Number(e.target.value) }))} className={sbkInput} />
        </SbkField>
        <div data-testid="sbk-line-calc" className="col-span-2 -mx-3 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
          {priceBasis !== "unit" && (
            <div className="flex justify-between gap-2"><span className="font-bold">{tUi(lang, "ls.divided_total", "Divided total")}</span>
              <bdi dir="ltr" className="tabular-nums" data-testid="sbk-divided">{number(calculatedNet)} kg ÷ {number(basisDivisor(priceBasis, divisor))} = <b>{number(billed)}</b></bdi></div>
          )}
          <div className="flex justify-between gap-2"><span className="font-bold">{tUi(lang, "ls.line_amount", "Amount")}</span>
            <bdi dir="ltr" className="tabular-nums" data-testid="sbk-amount">{number(billed)} × {number(unitPrice)} = <b className="text-[13px]">{currencies.sales || ""} {number(billed * unitPrice)}</b></bdi></div>
        </div>
      </div>

      {isOverStock && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-bold text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />{tUi(lang, "sales.stk_err_over", "Quantity exceeds the remaining stock of this lot.")} <bdi>({number(availableQty)} {qtyName})</bdi>
        </p>
      )}
      {stockError && !isOverStock && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] font-bold text-amber-800">{stockError}</p>}

      <div className="grid grid-cols-[auto_1fr] gap-2">
        <button type="button" onClick={clearEntry} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{s("sbk.clear")}</button>
        <button type="button" data-testid="sbk-add-item" disabled={isOverStock} onClick={handleAddOrUpdateItem}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50">
          <Plus className="h-4 w-4" aria-hidden="true" />{editingIndex !== null ? s("sbk.update_item") : s("sbk.add_item")}
        </button>
      </div>
      <SbkStepNav lang={lang} onBack={onBack} onNext={onNext} busy={busy} />
    </>
  );

  return (
    <SbkFrame testId="sbk-step-2" step={2} lang={lang} goodsEntries={goodsEntries} left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} onEdit={handleEditEntry} onDelete={onDelete}>
        <SbkCard testId="sbk-goods-report" title={s("sbk.goods_report")} icon={FileText} tone="amber">
          <SbkReportBox lang={lang} kind="goods" value={form.orderReportRemarks} rows={4} placeholder={s("sbk.goods_report_long_ph")}
            onChange={(value) => setForm((p) => ({ ...p, orderReportRemarks: value }))}
            onSave={onSaveDraft} busy={busy} saveLabel={s("sbk.save_report")} />
        </SbkCard>
      </SbkRightSide>

      {pickerGroup && createPortal(<SalesStockPanel
        open
        onClose={() => setPickerGroup(null)}
        onConfirm={(lot, group) => {
          setStockGroup(group);
          handleStockSelected(lot, group);
          setPickerGroup(null);
        }}
        initialGroup={pickerGroup}
        lang={lang}
      />, document.body)}
    </SbkFrame>
  );
}
