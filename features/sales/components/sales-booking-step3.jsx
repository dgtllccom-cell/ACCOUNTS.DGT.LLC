"use client";
import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CreditCard, Ship, Truck } from "lucide-react";
import { BookingRouteFields } from "@/features/location-master/components/booking-route-fields";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import {
  SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkSection, SbkSelect, sbkInput, sbkTotals, useSbk,
} from "./sales-booking-shell";

const CURRENCIES = ["AED", "USD", "EUR", "GBP", "PKR", "AFN", "INR", "CNY", "SAR", "IRR"];
const SHIPPING_LINES = ["MSC", "Maersk", "CMA CGM", "Hapag-Lloyd", "COSCO", "ONE", "Evergreen", "PIL", "Emirates Shipping Line"];

/** Fields Step 3 requires before it can move on (local sales keep their simple form: no route / branch). */
export function salesBookingStep3Missing(form, isLocalSale = false) {
  const { sales, final, rate } = getBookingCurrencies(form);
  const missing = [];
  if (!form.shippingMode) missing.push("sbk.ship_type");
  if (!form.loadingDate) missing.push("sbk.loading_date");
  if (!form.receivedDate) missing.push("sbk.receiving_date");
  if (!isLocalSale) {
    if (!form.loadingCountry) missing.push("sbk.loading_country");
    if (!(form.loadingPort || form.loadingBorder || form.airportName)) missing.push("sbk.loading_port");
    if (!(form.receivedCountry || form.receivingCountry)) missing.push("sbk.receiving_country");
    if (!(form.receivedPort || form.receivingPort)) missing.push("sbk.receiving_port");
    if (!form.destinationBranchName) missing.push("sbk.destination_branch");
  }
  if (!form.paymentCondition) missing.push("sbk.payment_condition");
  if (!form.paymentQtyType) missing.push("sbk.quantity_type");
  if (!sales) missing.push("sbk.sales_currency");
  if (!final) missing.push("sbk.final_currency");
  if (sales && final && !rate.ok) missing.push("sbk.exchange_rate");
  return missing;
}

function useDestinationBranches(countryId) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!countryId) { setList([]); return; }
    let cancelled = false;
    fetch(`/api/branch-management/city-branches?countryId=${encodeURIComponent(countryId)}`, { credentials: "same-origin" })
      .then((r) => r.json()).then((j) => { if (!cancelled) setList(Array.isArray(j?.cityBranches) ? j.cityBranches : []); })
      .catch(() => { if (!cancelled) setList([]); });
    return () => { cancelled = true; };
  }, [countryId]);
  return list;
}

export function SalesBookingStep3({
  form, setForm, goodsEntries = [], lang = "en", onNext, onBack, onCurrencyChange,
  isLocalSale = false, stepHeader, busy = false, currencyReadOnly = false,
}) {
  const s = useSbk(lang);
  const [showMissing, setShowMissing] = useState(false);
  const set = (patch) => setForm((p) => ({ ...p, ...patch }));
  const change = onCurrencyChange ?? ((key, value) => set({ [key]: value }));
  const { sales, rate } = getBookingCurrencies(form);
  const totals = sbkTotals(form, goodsEntries);
  const salesAmount = totals.salesSingle?.[1] ?? null;
  const destinations = useDestinationBranches(form.receivedCountryId || "");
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
  const currencySelect = (id, value, key) => (
    <select id={id} data-testid={id} value={value || ""} disabled={currencyReadOnly} onChange={(e) => change(key, e.target.value)} className={sbkInput}>
      <option value="">{s("sbk.select")}</option>
      {[...new Set([...CURRENCIES, value].filter(Boolean))].map((code) => <option key={code} value={code}>{code}</option>)}
    </select>
  );
  const next = () => {
    if (missing.length) { setShowMissing(true); return; }
    onNext?.();
  };

  const left = (
    <>
      <SbkPanelTitle icon={Ship}>{s("sbk.panel_shipping")}</SbkPanelTitle>
      <SbkSection icon={Truck} tone="indigo">{s("sbk.shipping_info")}</SbkSection>
      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.ship_type")} required htmlFor="sbk-ship-type">
          <SbkSelect lang={lang} list="ship" id="sbk-ship-type" testId="sbk-ship-type" value={form.shippingMode} onChange={(v) => set({ shippingMode: v, shipmentType: v })} />
        </SbkField>
        <SbkField label={s("sbk.shipping_line")} htmlFor="sbk-shipping-line">
          <select id="sbk-shipping-line" value={form.shippingLine || ""} onChange={(e) => set({ shippingLine: e.target.value })} className={sbkInput}>
            <option value="">{s("sbk.select_shipping_line")}</option>
            {[...new Set([...SHIPPING_LINES, form.shippingLine].filter(Boolean))].map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </SbkField>
        <SbkField label={s("sbk.loading_date")} required htmlFor="sbk-loading-date">
          <input id="sbk-loading-date" data-testid="sbk-loading-date" type="date" value={form.loadingDate || ""} onChange={(e) => set({ loadingDate: e.target.value })} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.receiving_date")} required htmlFor="sbk-receiving-date">
          <input id="sbk-receiving-date" data-testid="sbk-receiving-date" type="date" value={form.receivedDate || ""} onChange={(e) => set({ receivedDate: e.target.value })} className={sbkInput} />
        </SbkField>
      </div>

      {!isLocalSale && (
        <>
          <BookingRouteFields side="loading" testId="sales-booking-loading-route" className="grid grid-cols-2 gap-2"
            shippingMode={mode || "By Sea"} countryLabel={`${s("sbk.loading_country")} *`}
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
            shippingMode={mode || "By Sea"} countryLabel={`${s("sbk.receiving_country")} *`}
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
      {!isLocalSale && (
        <SbkField label={s("sbk.destination_branch")} required htmlFor="sbk-destination-branch">
          <select id="sbk-destination-branch" data-testid="sbk-destination-branch" value={form.destinationBranchId || (form.destinationBranchName ? "__saved__" : "")}
            onChange={(e) => {
              const b = destinations.find((x) => x.id === e.target.value);
              set({ destinationBranchId: b?.id || "", destinationBranchName: b?.name || "" });
            }} className={sbkInput}>
            <option value="">{form.receivedCountryId ? s("sbk.select") : s("sbk.pick_receiving_country_first")}</option>
            {form.destinationBranchName && !destinations.some((b) => b.id === form.destinationBranchId) && (
              <option value={form.destinationBranchId || "__saved__"}>{form.destinationBranchName}</option>
            )}
            {destinations.map((b) => <option key={b.id} value={b.id}>{b.name}{b.code ? ` (${b.code})` : ""}</option>)}
          </select>
        </SbkField>
      )}

      <SbkSection icon={CreditCard} tone="indigo">{s("sbk.payment_info")}</SbkSection>
      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.payment_condition")} required htmlFor="sbk-payment-condition">
          <SbkSelect lang={lang} list="cond" id="sbk-payment-condition" testId="sbk-payment-condition" value={form.paymentCondition} onChange={(v) => set({ paymentCondition: v })} />
        </SbkField>
        <SbkField label={s("sbk.quantity_type")} required htmlFor="sbk-qty-type">
          <SbkSelect lang={lang} list="qtytype" id="sbk-qty-type" testId="sbk-qty-type" value={form.paymentQtyType} onChange={(v) => set({ paymentQtyType: v })} />
        </SbkField>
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
        <SbkField label={s("sbk.final_payment_date")} htmlFor="sbk-final-date">
          <input id="sbk-final-date" type="date" value={form.paymentDate || ""} onChange={(e) => set({ paymentDate: e.target.value })} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.sales_currency")} required htmlFor="sbk-s3-sales-currency">{currencySelect("sbk-s3-sales-currency", sales, "salesCurrency")}</SbkField>
        <SbkField label={s("sbk.final_currency")} required htmlFor="sbk-s3-final-currency">{currencySelect("sbk-s3-final-currency", form.secondaryCurrency || "", "secondaryCurrency")}</SbkField>
      </div>
      <SbkField label={`${s("sbk.exchange_rate")} (${s("sbk.sales_to_final")})`} required htmlFor="sbk-s3-rate">
        <div className="flex gap-1.5" dir="ltr">
          <input id="sbk-s3-rate" type="number" inputMode="decimal" min="0" step="any" placeholder="0.000"
            value={rate.sameCurrency ? 1 : form.exchangeRate ?? ""} readOnly={currencyReadOnly || rate.sameCurrency}
            onChange={(e) => change("exchangeRate", e.target.value === "" ? "" : Number(e.target.value))} className={sbkInput} />
          <select aria-label={s("sbk.rate_operator")} value={form.operator === "/" ? "/" : "*"} disabled={currencyReadOnly || rate.sameCurrency}
            onChange={(e) => change("operator", e.target.value)} className="h-9 w-16 shrink-0 rounded-lg border border-slate-200 bg-white px-1 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="*">×</option><option value="/">÷</option>
          </select>
        </div>
      </SbkField>
      <SbkField label={s("sbk.remarks_note")} htmlFor="sbk-payment-remarks">
        <textarea id="sbk-payment-remarks" rows={2} value={form.paymentRemarks || ""} placeholder={s("sbk.remarks_ph")}
          onChange={(e) => set({ paymentRemarks: e.target.value })}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950" />
      </SbkField>

      {showMissing && missing.length > 0 && (
        <div role="alert" data-testid="sbk-step3-missing" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
          <p className="font-bold">{s("sbk.fill_required")}</p>
          <p>{missing.map((key) => s(key)).join(" · ")}</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onBack} className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back")}
        </button>
        <button type="button" data-testid="sbk-next" disabled={busy} onClick={next} className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-blue-700 text-sm font-semibold text-white shadow hover:bg-blue-800 disabled:opacity-50">
          {s("sbk.next")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </>
  );

  return (
    <SbkFrame testId="sbk-step-3" left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} />
    </SbkFrame>
  );
}
