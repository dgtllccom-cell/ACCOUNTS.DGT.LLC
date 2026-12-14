"use client";
import React, { useRef, useState } from "react";
import { CreditCard, Ship, Truck } from "lucide-react";
import { BookingRouteFields } from "@/features/location-master/components/booking-route-fields";
import {
  SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkSection, SbkSelect, SbkStepNav, sbkInput, sbkTotals, useSbk, useSbkTopActionsSlot,
} from "./sales-booking-shell";

const SHIPPING_LINES = ["MSC", "Maersk", "CMA CGM", "Hapag-Lloyd", "COSCO", "ONE", "Evergreen", "PIL", "Emirates Shipping Line"];

/** Fields Step 3 requires before it can move on (local sales keep their simple form: no route / branch). */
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
  }
  if (!form.paymentCondition) missing.push("sbk.payment_condition");
  if (!form.paymentQtyType) missing.push("sbk.quantity_type");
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
  const topSlot = useSbkTopActionsSlot();
  const set = (patch) => setForm((p) => ({ ...p, ...patch }));
  const totals = sbkTotals(form, goodsEntries);
  const salesAmount = totals.salesSingle?.[1] ?? null;
  const credit = isCreditCondition(form.paymentCondition);
  const missing = salesBookingStep3Missing(form, isLocalSale);
  const mode = form.shippingMode || "";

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
      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.loading_date")} required htmlFor="sbk-loading-date">
          <input id="sbk-loading-date" data-testid="sbk-loading-date" type="date" value={form.loadingDate || ""} onChange={(e) => set({ loadingDate: e.target.value })} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.receiving_date")} required htmlFor="sbk-receiving-date">
          <input id="sbk-receiving-date" data-testid="sbk-receiving-date" type="date" value={form.receivedDate || ""} onChange={(e) => set({ receivedDate: e.target.value })} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.ship_type")} required htmlFor="sbk-ship-type" className="col-span-2">
          <SbkSelect lang={lang} list="ship" id="sbk-ship-type" testId="sbk-ship-type" value={form.shippingMode} onChange={(v) => set({ shippingMode: v, shipmentType: v })} />
        </SbkField>
      </div>

      {!isLocalSale && (
        <>
          <BookingRouteFields side="loading" testId="sales-booking-loading-route" className="grid grid-cols-2 gap-2"
            shippingMode={mode || "By Sea"} countryLabel={`${s("sbk.loading_country")} *`} autoPickLocation
            value={{ countryId: form.loadingCountryId || "", countryName: form.loadingCountry || "", locationId: form.loadingLocationId || "",
              locationName: form.loadingPort || form.airportName || form.loadingBorder || "" }}
            onChange={(leg) => setForm((p) => {
              const m = p.shippingMode || "By Sea";
              return {
                ...p, loadingCountryId: leg.countryId, loadingCountry: leg.countryName,
                loadingLocationId: leg.locationId, loadingPort: leg.locationName, loadingLocation: leg.locationName,
                ...(m === "By Air" ? { airportName: leg.locationName } : {}),
                ...(m === "By Road" ? { loadingBorder: leg.locationName } : {}),
              };
            })} />
          <BookingRouteFields side="receiving" testId="sales-booking-receiving-route" className="grid grid-cols-2 gap-2"
            shippingMode={mode || "By Sea"} countryLabel={`${s("sbk.receiving_country")} *`} autoPickLocation
            value={{ countryId: form.receivedCountryId || "", countryName: form.receivedCountry || form.destinationCountry || "",
              locationId: form.receivedLocationId || "", locationName: form.receivedPort || form.receivingPort || form.destinationPort || "" }}
            onChange={(leg) => setForm((p) => {
              const m = p.shippingMode || "By Sea";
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

      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.container_type")} htmlFor="sbk-container-type">
          <SbkSelect lang={lang} list="ctype" id="sbk-container-type" value={form.containerType} onChange={(v) => set({ containerType: v })} />
        </SbkField>
        <SbkField label={s("sbk.container_size")} htmlFor="sbk-container-size">
          <SbkSelect lang={lang} list="csize" id="sbk-container-size" value={form.containerSize} onChange={(v) => set({ containerSize: v })} />
        </SbkField>
      </div>
      <SbkSection icon={CreditCard} tone="indigo">{s("sbk.payment_info")}</SbkSection>
      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.payment_condition")} required htmlFor="sbk-payment-condition">
          <SbkSelect lang={lang} list="cond" id="sbk-payment-condition" testId="sbk-payment-condition" value={form.paymentCondition}
            onChange={(v) => set(isCreditCondition(v) ? { paymentCondition: v, advancePercent: "", advanceAmount: "", advancePaymentDate: "" } : { paymentCondition: v })} />
        </SbkField>
        <SbkField label={s("sbk.quantity_type")} required htmlFor="sbk-qty-type">
          <SbkSelect lang={lang} list="qtytype" id="sbk-qty-type" testId="sbk-qty-type" value={form.paymentQtyType} onChange={(v) => set({ paymentQtyType: v })} />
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
      <SbkStepNav lang={lang} slot={topSlot} onBack={onBack} onNext={next} busy={busy} />
    </>
  );

  return (
    <SbkFrame testId="sbk-step-3" left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} />
    </SbkFrame>
  );
}
