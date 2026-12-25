"use client";
import React from "react";
import { Building2, ChevronRight, Coins, FileText, Package, Users } from "lucide-react";
import { VoiceFormFill } from "@/components/voice-form-fill";
import { SearchSelect } from "@/components/ui/search-select";
import { getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n/ui";
import {
  SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkSection, SbkSelect, SbkShipType, sbkInput, sbkLabel, useAccountScopeIssues, useSbk,
} from "./sales-booking-shell";
import { SbkOptionSelect } from "./sales-booking-options";

const CURRENCIES = ["AED", "USD", "EUR", "GBP", "PKR", "AFN", "INR", "CNY", "SAR", "IRR"];

export function accountOptionsOf(dbAccounts) {
  return (dbAccounts || []).map((acc) => ({
    value: acc.accountCode || acc.code || acc.id,
    label: `${acc.accountCode || acc.code || ""} - ${acc.accountName || acc.name || ""}`,
    primaryText: acc.accountName || acc.name || "",
    code: acc.accountCode || acc.code || "",
    companyName: acc.companyName || undefined,
    category: acc.kind || acc.category || undefined,
    phone: acc.mobile || acc.phone || undefined,
    email: acc.email || undefined,
    city: acc.cityBranchName || acc.branchName || undefined,
    country: acc.countryName || undefined,
    status: acc.status === "inactive" ? "Inactive" : "Active",
    isAccountCard: true,
    rawAccount: acc,
  }));
}

export function SalesBookingStep1({
  form, setForm, goodsEntries = [], lang = "en", onNext, onCurrencyChange, currencyReadOnly = false,
  dbAccounts = [], applyAccountMaster, stepHeader, busy = false,
}) {
  const s = useSbk(lang);
  const scopeIssue = useAccountScopeIssues(form, lang);
  const accountOptions = React.useMemo(() => accountOptionsOf(dbAccounts), [dbAccounts]);
  const { sales, final, rate } = getBookingCurrencies(form);
  const change = onCurrencyChange ?? ((key, value) => setForm((p) => ({ ...p, [key]: value })));
  const find = (val) => accountOptions.find((o) => o.value === val)?.rawAccount
    || dbAccounts.find((a) => (a.accountCode || a.code || a.id) === val);

  const pickCustomer = (val) => {
    const acc = find(val);
    if (!acc) {
      setForm((p) => ({ ...p, customerAccountNo: "", customerAccountName: "", customerAccountId: null, customerAccountLedgerId: null, customerId: null, customerName: "" }));
      return;
    }
    applyAccountMaster?.("purchase", acc);
    setForm((p) => ({
      ...p,
      customerAccountNo: acc.accountCode || acc.code || "",
      customerAccountName: acc.accountName || acc.name || "",
      customerAccountBranch: acc.cityBranchName || acc.branchName || p.branchName || "",
      customerAccountKind: acc.kind || acc.businessName || p.customerAccountKind || "",
      customerCompanyName: acc.companyName || "",
      customerCompanyAddress: acc.companyName ? acc.address || "" : "",
      customerLicenseNo: acc.licenseNo || "",
      customerGstTrn: acc.gstTrn || "",
    }));
  };
  const pickSales = (val) => {
    const acc = find(val);
    if (!acc) {
      setForm((p) => ({ ...p, salesAccountNo: "", salesAccountName: "", salesAccountLedgerId: null, salesAccountCountry: "" }));
      return;
    }
    applyAccountMaster?.("sales", acc);
    setForm((p) => ({
      ...p,
      salesAccountNo: acc.accountCode || acc.code || "",
      salesAccountName: acc.accountName || acc.name || "",
      salesAccountCountry: acc.countryName || "",
      salesAccountBranch: acc.cityBranchName || acc.branchName || p.branchName || "",
      salesAccountKind: acc.kind || acc.businessName || p.salesAccountKind || "",
      salesCompanyName: acc.companyName || p.salesCompanyName || "",
      salesCompanyAddress: acc.companyName ? acc.address || "" : p.salesCompanyAddress || "",
      salesLicenseNo: acc.licenseNo || "",
      salesGstTrn: acc.gstTrn || "",
    }));
  };

  const currencySelect = (id, value, key) => (
    <select id={id} data-testid={id} value={value || ""} disabled={currencyReadOnly} onChange={(e) => change(key, e.target.value)} className={sbkInput}>
      <option value="">{s("sbk.select")}</option>
      {[...new Set([...CURRENCIES, value].filter(Boolean))].map((code) => <option key={code} value={code}>{code}</option>)}
    </select>
  );

  const left = (
    <>
      <SbkPanelTitle icon={FileText}>{s("sbk.panel_booking")}</SbkPanelTitle>

      <VoiceFormFill context="sales" lang={lang} compact light
        onApply={(f) => setForm((prev) => ({
          ...prev,
          ...(f.customerName ? { customerAccountName: String(f.customerName) } : {}),
          ...(f.currencyCode ? { salesCurrency: String(f.currencyCode).toUpperCase().slice(0, 3) } : {}),
        }))} />

      {/* opened from a stock lot (Goods Transfer Journal): the goods are filled in Step 2, once the accounts are saved */}
      {goodsEntries.length === 0 && form.goodsName && (form.stockLotNo || form.managedLotId) && (
        <div data-testid="sbk-lot-waiting" className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-[11px] text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          <Package className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0">
            <span className="font-semibold">{s("sbk.lot_waiting_title")}: </span>
            <bdi className="break-words">{[form.goodsName, form.stockLotNo, form.qtyNo > 0 ? `${form.qtyNo} ${form.qtyName || ""}`.trim() : null].filter(Boolean).join(" · ")}</bdi>
            <span className="block text-blue-800 dark:text-blue-200">{s("sbk.lot_waiting_hint")}</span>
          </p>
        </div>
      )}

      <SbkSection icon={Users} tone="green">{s("sbk.accounts")}</SbkSection>
      <SbkField label={s("sbk.customer_account_dr")} required>
        <div data-testid="sbk-customer-picker">
          <SearchSelect value={form.customerAccountNo} onValueChange={pickCustomer} options={accountOptions}
            placeholder={s("sbk.search_customer_ph")} accountCards clearable />
        </div>
        {scopeIssue.customer && <p role="alert" data-testid="sbk-scope-customer" className="mt-1 text-[11px] font-semibold text-red-700">{s("sbk.account_other_branch")}</p>}
      </SbkField>
      <SbkField label={s("sbk.sales_account_cr")} required>
        <div data-testid="sbk-sales-picker">
          <SearchSelect value={form.salesAccountNo} onValueChange={pickSales} options={accountOptions}
            placeholder={s("sbk.search_sales_ph")} accountCards clearable />
        </div>
        {scopeIssue.sales && <p role="alert" data-testid="sbk-scope-sales" className="mt-1 text-[11px] font-semibold text-red-700">{s("sbk.account_other_branch")}</p>}
      </SbkField>

      <SbkSection icon={Coins} tone="purple">{s("sbk.currency")}</SbkSection>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.sales_currency")} required htmlFor="sbk-sales-currency">
          {currencySelect("sbk-sales-currency", sales, "salesCurrency")}
        </SbkField>
        <SbkField label={s("sbk.exchange_rate")} required htmlFor="sbk-rate">
          <input id="sbk-rate" data-testid="sbk-rate" type="number" inputMode="decimal" min="0" step="any" placeholder="0.000" dir="ltr"
            value={rate.sameCurrency ? 1 : form.exchangeRate ?? ""} readOnly={currencyReadOnly || rate.sameCurrency}
            onChange={(e) => change("exchangeRate", e.target.value === "" ? "" : Number(e.target.value))} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.final_invoice_currency")} required htmlFor="sbk-final-currency">
          {currencySelect("sbk-final-currency", form.secondaryCurrency || "", "secondaryCurrency")}
        </SbkField>
        <div role="group" aria-label={s("sbk.multiply_divide")} className="min-w-0">
          <span className={sbkLabel}>{s("sbk.multiply_divide")}<span className="text-red-500"> *</span></span>
          <div className="grid grid-cols-2 gap-1.5" dir="ltr">
            {[["*", "×", "sbk.multiply"], ["/", "÷", "sbk.divide"]].map(([op, sign, key]) => {
              const active = (form.operator === "/" ? "/" : "*") === op;
              return (
                <button key={op} type="button" data-testid={`sbk-op-${op === "*" ? "mul" : "div"}`} aria-pressed={active} aria-label={s(key)} title={s(key)}
                  disabled={currencyReadOnly || rate.sameCurrency} onClick={() => change("operator", op)}
                  className={cn("h-9 rounded-lg border text-base font-bold disabled:opacity-50",
                    active ? "border-blue-700 bg-blue-700 text-white" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200")}>
                  {sign}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-[11px] text-violet-800 dark:text-violet-200">
        {s("sbk.formula_hint")}
        {rate.ok && sales && final && <bdi className="ms-1 font-semibold" dir="ltr">({sales} {rate.operator === "/" ? "÷" : "×"} {rate.rate} → {final})</bdi>}
      </p>

      <SbkSection icon={Building2} tone="blue">{s("sbk.bill_options")}</SbkSection>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.invoice_payment_type")} required htmlFor="sbk-payment-type">
          <SbkOptionSelect lang={lang} list="pay" id="sbk-payment-type" testId="sbk-payment-type" value={form.paymentType} onChange={(v) => setForm((p) => ({ ...p, paymentType: v }))} />
        </SbkField>
        <SbkField label={s("sbk.ship_option")} required htmlFor="sbk-ship-option">
          <SbkShipType lang={lang} id="sbk-ship-option" form={form} setForm={setForm} />
        </SbkField>
      </div>
      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <SbkField label={s("sbk.status")} htmlFor="sbk-status">
          <SbkSelect lang={lang} list="status" id="sbk-status" value={form.salesStatus || "Draft"} onChange={(v) => setForm((p) => ({ ...p, salesStatus: v || "Draft" }))} />
        </SbkField>
        <SbkField label={t(lang, "pbk.payment_method", "Payment Method")} htmlFor="sbk-payment-method">
          <SbkOptionSelect lang={lang} list="paymethod" id="sbk-payment-method" testId="sbk-payment-method" value={form.paymentMethod} onChange={(v) => setForm((p) => ({ ...p, paymentMethod: v }))} />
        </SbkField>
      </div>
      <SbkField label={s("sbk.booking_remarks")} htmlFor="sbk-remarks">
        <textarea id="sbk-remarks" rows={3} value={form.remarks || ""} placeholder={s("sbk.booking_remarks_ph")}
          onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
          className="w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950" />
      </SbkField>
      <div className="flex justify-end">
        <button type="button" data-testid="sbk-next" disabled={busy} onClick={onNext}
          className="inline-flex h-10 items-center gap-1 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white shadow hover:bg-blue-800 disabled:opacity-50">
          {s("sbk.next_goods")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </>
  );

  return (
    <SbkFrame testId="sbk-step-1" step={1} lang={lang} goodsEntries={goodsEntries} left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} />
    </SbkFrame>
  );
}
