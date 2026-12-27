"use client";
import React, { useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Container, CreditCard, Plus, Ship, Trash2, Truck } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { legMode } from "@/lib/purchases/booking-steps";
import { BookingRouteFields } from "@/features/location-master/components/booking-route-fields";
import {
  SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkSection, SbkSelect, SbkShipType, SbkStepNav, sbkInput, sbkTotals, useSbk,
} from "./sales-booking-shell";
import { SbkOptionSelect } from "./sales-booking-options";

const SHIPPING_LINES = ["MSC", "Maersk", "CMA CGM", "Hapag-Lloyd", "COSCO", "ONE", "Evergreen", "PIL", "Emirates Shipping Line"];

/** Fields Step 3 requires before it can move on (local sales keep their simple form: no route / branch). */
/** Transit legs between loading and receiving (e.g. By Road to the port, then By Sea): one row per stop. */
export function salesTransitStops(form) {
  return Array.isArray(form?.transitStops) ? form.transitStops : [];
}

export function salesBookingStep3Missing(form, isLocalSale = false) {
  // Sales / final currency and the exchange rate are chosen (and validated) in Step 1 only.
  const missing = [];
  if (!form.shippingMode) missing.push("sbk.ship_type");
  if (!form.loadingDate) missing.push("sbk.loading_date");
  if (!form.receivedDate) missing.push("sbk.receiving_date");
  if (!isLocalSale) {
    if (!form.loadingCountry) missing.push("sbk.loading_country");
    if (!(form.loadingPort || form.loadingBorder || form.airportName)) missing.push("sbk.loading_port");
    if (!(form.receivedCountry || form.receivingCountry)) missing.push("sbk.receiving_country");
    if (!(form.receivedPort || form.receivingPort)) missing.push("sbk.receiving_port");
    const stops = salesTransitStops(form);
    if (stops.some((stop) => !stop.mode || !stop.exitMode || !stop.countryName)) missing.push("sbk.transit_stage");
    // Goods loaded by sea and received by road (e.g. India → Karachi → Torkham) must name the transit country/port in between.
    else if (stops.length === 0 && legMode(form, "loading") === "By Sea" && legMode(form, "receiving") === "By Road") missing.push("sbk.transit_stage");
  }
  if (!form.paymentCondition) missing.push("sbk.payment_condition");
  return missing;
}

/** Credit sales carry no advance: only the (credit) payment date is asked. */
export function isCreditCondition(value) {
  return /credit/i.test(String(value || ""));
}

export function SalesBookingStep3({
  form, setForm, goodsEntries = [], lang = "en", onNext, onBack, onCurrencyChange: _onCurrencyChange,
  isLocalSale = false, stepHeader, busy = false, currencyReadOnly: _currencyReadOnly = false,
}) {
  const s = useSbk(lang);
  const [showMissing, setShowMissing] = useState(false);
  const missingRef = useRef(null);
  const set = (patch) => setForm((p) => ({ ...p, ...patch }));
  const totals = sbkTotals(form, goodsEntries);
  const salesAmount = totals.salesSingle?.[1] ?? null;
  const credit = isCreditCondition(form.paymentCondition);
  const missing = salesBookingStep3Missing(form, isLocalSale);
  const mode = form.shippingMode || "";
  const stops = salesTransitStops(form);
  const writeStops = (list) => setForm((p) => ({
    ...p, transitStops: list, hasTransit: list.length > 0,
    // flat keys kept for older readers (first stop)
    transitCountry: list[0]?.countryName || "", transitCountryId: list[0]?.countryId || "",
    transitPort: list[0]?.locationName || "", transitLocationId: list[0]?.locationId || "", transitMode: list[0]?.mode || "", transitExitMode: list[0]?.exitMode || "",
    transitEntryPort: list[0]?.locationName || "",
    transitExitPort: list[0]?.exitLocationName || "", transitExitLocationId: list[0]?.exitLocationId || "",
  }));
  const addStop = () => writeStops([...stops, { mode: mode === "By Road" ? "By Sea" : "By Road", exitMode: "", countryId: "", countryName: "", locationId: "", locationName: "", exitLocationId: "", exitLocationName: "", date: "" }]);
  const removeStop = (i) => writeStops(stops.filter((_, j) => j !== i));
  const setStop = (i, patch) => writeStops(stops.map((stop, j) => (j === i ? { ...stop, ...patch } : stop)));

  const setAdvancePercent = (value) => {
    const pct = value === "" ? "" : Number(value);
    set({ advancePercent: pct, advanceAmount: pct === "" || salesAmount == null ? "" : Math.round(salesAmount * pct) / 100 });
  };
  const setAdvanceAmount = (value) => {
    const amt = value === "" ? "" : Number(value);
    set({ advanceAmount: amt, advancePercent: amt === "" || !salesAmount ? form.advancePercent ?? "" : Math.round((amt / salesAmount) * 10000) / 100 });
  };
  const next = () => {
    if (missing.length) {
      setShowMissing(true);
      setTimeout(() => missingRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 30);
      return;
    }
    setShowMissing(false);
    onNext?.();
  };

  const dateField = (labelKey, id, field) => (
    <SbkField label={s(labelKey)} required htmlFor={id}>
      <input id={id} data-testid={id} type="date" value={form[field] || ""} onChange={(e) => set({ [field]: e.target.value })} className={sbkInput} />
    </SbkField>
  );

  const left = (
    <>
      <SbkPanelTitle icon={Ship}>{s("sbk.panel_shipping")}</SbkPanelTitle>
      <SbkSection icon={Truck} tone="indigo">{s("sbk.shipping_info")}</SbkSection>
      <SbkField label={s("sbk.shipping_line")} htmlFor="sbk-shipping-line">
        <select id="sbk-shipping-line" data-testid="sbk-shipping-line" value={form.shippingLine || ""} onChange={(e) => set({ shippingLine: e.target.value })} className={sbkInput}>
          <option value="">{s("sbk.select_shipping_line")}</option>
          {[...new Set([...SHIPPING_LINES, form.shippingLine].filter(Boolean))].map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </SbkField>
      <SbkField label={s("sbk.ship_type")} required htmlFor="sbk-ship-type">
        <SbkShipType lang={lang} id="sbk-ship-type" form={form} setForm={setForm} />
      </SbkField>
      {!isLocalSale && (
        <>
          <SbkSection icon={ArrowUpRight}>{t(lang, "pbk.leg_loading")}</SbkSection>
          {dateField("sbk.loading_date", "sbk-loading-date", "loadingDate")}
          <BookingRouteFields side="loading" testId="sales-booking-loading-route" className="flex flex-col sm:grid sm:grid-cols-2 gap-2"
            shippingMode={legMode(form, "loading")} onModeChange={(v) => set({ loadingMode: v })} countryLabel={`${s("sbk.loading_country")} *`} 
            value={{ countryId: form.loadingCountryId || "", countryName: form.loadingCountry || "", locationId: form.loadingLocationId || "",
              locationName: form.loadingPort || form.airportName || form.loadingBorder || "" }}
            onChange={(leg) => setForm((p) => {
              const m = legMode(p, "loading");
              return {
                ...p, loadingCountryId: leg.countryId, loadingCountry: leg.countryName,
                loadingLocationId: leg.locationId, loadingPort: leg.locationName, loadingLocation: leg.locationName,
                ...(m === "By Air" ? { airportName: leg.locationName } : {}),
                ...(m === "By Road" ? { loadingBorder: leg.locationName } : {}),
              };
            })} />
          <SbkSection icon={ArrowLeftRight} actions={(
            <button type="button" data-testid="sbk-transit-add" onClick={addStop}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <Plus className="h-3 w-3" aria-hidden="true" />{s("sbk.transit_add")}
            </button>
          )}>{s("sbk.transit_stage")}</SbkSection>
          <div data-testid="sbk-transit" className="space-y-3">
            {stops.length === 0 && <p className="text-[11px] text-slate-600 dark:text-slate-300">{s("sbk.transit_none")}</p>}
            {stops.map((stop, i) => (
              <div key={i} data-testid={`sbk-transit-${i}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{s("sbk.transit_stop")} {i + 1}</span>
                  <button type="button" data-testid={`sbk-transit-remove-${i}`} onClick={() => removeStop(i)} aria-label={s("sbk.transit_remove")}
                    className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>
                <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
                  <SbkField label={s("sbk.transit_mode")} required htmlFor={`sbk-transit-mode-${i}`}>
                    <SbkSelect lang={lang} list="leg" id={`sbk-transit-mode-${i}`} testId={`sbk-transit-mode-${i}`} value={stop.mode} onChange={(v) => setStop(i, { mode: v, locationId: "", locationName: "" })} />
                  </SbkField>
                  <SbkField label={s("sbk.transit_exit_mode")} required htmlFor={`sbk-transit-exit-mode-${i}`}>
                    <SbkSelect lang={lang} list="leg" id={`sbk-transit-exit-mode-${i}`} testId={`sbk-transit-exit-mode-${i}`} value={stop.exitMode || ""} onChange={(v) => setStop(i, { exitMode: v, exitLocationId: "", exitLocationName: "" })} />
                  </SbkField>
                  <SbkField label={s("sbk.transit_date")} htmlFor={`sbk-transit-date-${i}`}>
                    <input id={`sbk-transit-date-${i}`} type="date" value={stop.date || ""} onChange={(e) => setStop(i, { date: e.target.value })} className={sbkInput} />
                  </SbkField>
                </div>
                <BookingRouteFields side="loading" testId={`sbk-transit-route-${i}`} className="grid grid-cols-1 gap-2"
                  shippingMode={stop.mode || "By Sea"} countryLabel={`${s("sbk.transit_country")} *`} locationLabel={s("pbk.transit_entry_port")} 
                  value={{ countryId: stop.countryId || "", countryName: stop.countryName || "", locationId: stop.locationId || "", locationName: stop.locationName || "" }}
                  onChange={(leg) => {
                    const countryChanged = (stop.countryId || "") !== (leg.countryId || "");
                    setStop(i, {
                      countryId: leg.countryId, countryName: leg.countryName,
                      locationId: leg.locationId, locationName: leg.locationName,
                      ...(countryChanged ? { exitLocationId: "", exitLocationName: "" } : {}),
                    });
                  }} />
                <BookingRouteFields side="receiving" testId={`sbk-transit-exit-route-${i}`} className="grid grid-cols-1 gap-2"
                    shippingMode={stop.exitMode || stop.mode || "By Sea"} hideCountry locationLabel={s("pbk.transit_exit_port")}
                    value={{ countryId: stop.countryId || "", countryName: stop.countryName || "", locationId: stop.exitLocationId || "", locationName: stop.exitLocationName || "" }}
                    onChange={(leg) => setStop(i, { exitLocationId: leg.locationId, exitLocationName: leg.locationName })} />
              </div>
            ))}
          </div>
          <SbkSection icon={ArrowDownLeft}>{t(lang, "pbk.leg_receiving")}</SbkSection>
          {dateField("sbk.receiving_date", "sbk-receiving-date", "receivedDate")}
          <BookingRouteFields side="receiving" testId="sales-booking-receiving-route" className="flex flex-col sm:grid sm:grid-cols-2 gap-2"
            shippingMode={legMode(form, "receiving")} onModeChange={(v) => set({ receivingMode: v })} countryLabel={`${s("sbk.receiving_country")} *`} 
            value={{ countryId: form.receivedCountryId || "", countryName: form.receivedCountry || form.destinationCountry || "",
              locationId: form.receivedLocationId || "", locationName: form.receivedPort || form.receivingPort || form.destinationPort || "" }}
            onChange={(leg) => setForm((p) => {
              const m = legMode(p, "receiving");
              const countryChanged = (p.receivedCountryId || "") !== (leg.countryId || "");
              return {
                ...p, receivedCountryId: leg.countryId, receivedCountry: leg.countryName, receivingCountry: leg.countryName,
                destinationCountry: leg.countryName,
                receivedLocationId: leg.locationId, receivedPort: leg.locationName, receivingPort: leg.locationName, receivedPortName: leg.locationName,
                ...(m === "By Air" ? { destinationAirportName: leg.locationName } : {}),
                ...(m === "By Road" ? { receivingBorder: leg.locationName } : {}),
                ...(countryChanged ? { destinationBranchId: "", destinationBranchName: "" } : {}),
              };
            })} />
        </>
      )}

      {isLocalSale && (
        <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
          {dateField("sbk.loading_date", "sbk-loading-date", "loadingDate")}
          {dateField("sbk.receiving_date", "sbk-receiving-date", "receivedDate")}
        </div>
      )}

      <SbkSection icon={Container}>{s("sbk.container")}</SbkSection>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.container_type")} htmlFor="sbk-container-type">
          <SbkOptionSelect lang={lang} list="ctype" id="sbk-container-type" value={form.containerType} onChange={(v) => set({ containerType: v })} />
        </SbkField>
        <SbkField label={s("sbk.container_size")} htmlFor="sbk-container-size">
          <SbkOptionSelect lang={lang} list="csize" id="sbk-container-size" value={form.containerSize} onChange={(v) => set({ containerSize: v })} />
        </SbkField>
      </div>
      <SbkSection icon={CreditCard} tone="indigo">{s("sbk.payment_info")}</SbkSection>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.payment_condition")} required htmlFor="sbk-payment-condition" className="col-span-2">
          <SbkOptionSelect lang={lang} list="cond" id="sbk-payment-condition" testId="sbk-payment-condition" value={form.paymentCondition}
            onChange={(v) => set(isCreditCondition(v) ? { paymentCondition: v, advancePercent: "", advanceAmount: "", advancePaymentDate: "" } : { paymentCondition: v })} />
        </SbkField>
        {!credit && (
          <>
            <SbkField label={s("sbk.advance_percent")} htmlFor="sbk-advance-pct">
              <input id="sbk-advance-pct" data-testid="sbk-advance-pct" type="number" inputMode="decimal" min="0" max="100" step="any" dir="ltr" placeholder="0"
                value={form.advancePercent ?? ""} onChange={(e) => setAdvancePercent(e.target.value)} className={sbkInput} />
            </SbkField>
            <SbkField label={s("sbk.advance_amount")} htmlFor="sbk-advance-amount">
              <input id="sbk-advance-amount" data-testid="sbk-advance-amount" type="number" inputMode="decimal" min="0" step="any" dir="ltr" placeholder="0.00"
                value={form.advanceAmount ?? ""} onChange={(e) => setAdvanceAmount(e.target.value)} className={sbkInput} />
            </SbkField>
            <SbkField label={s("sbk.advance_date")} htmlFor="sbk-advance-date">
              <input id="sbk-advance-date" type="date" value={form.advancePaymentDate || ""} onChange={(e) => set({ advancePaymentDate: e.target.value })} className={sbkInput} />
            </SbkField>
          </>
        )}
        <SbkField label={credit ? s("sbk.credit_payment_date") : s("sbk.final_payment_date")} htmlFor="sbk-final-date" className={credit ? "col-span-2" : ""}>
          <input id="sbk-final-date" data-testid="sbk-final-date" type="date" value={form.paymentDate || ""} onChange={(e) => set({ paymentDate: e.target.value })} className={sbkInput} />
        </SbkField>
      </div>
      <SbkField label={s("sbk.remarks_note")} htmlFor="sbk-payment-remarks">
        <textarea id="sbk-payment-remarks" rows={2} value={form.paymentRemarks || ""} placeholder={s("sbk.remarks_ph")}
          onChange={(e) => set({ paymentRemarks: e.target.value })}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950" />
      </SbkField>

      {showMissing && missing.length > 0 && (
        <div ref={missingRef} role="alert" data-testid="sbk-step3-missing" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
          <p className="font-bold">{s("sbk.fill_required")}</p>
          <p>{missing.map((key) => s(key)).join(" · ")}</p>
        </div>
      )}
      <SbkStepNav lang={lang} onBack={onBack} onNext={next} busy={busy} />
    </>
  );

  return (
    <SbkFrame testId="sbk-step-3" step={3} lang={lang} goodsEntries={goodsEntries} left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} />
    </SbkFrame>
  );
}
