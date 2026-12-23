"use client";

import React from "react";
import { Bell, Check, ChevronLeft, ChevronRight, ClipboardCheck, MapPin, NotebookPen } from "lucide-react";
import { SearchSelect } from "@/components/ui/search-select";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import {
  SbkField, SbkFrame, SbkPanelTitle, SbkRightSide, SbkRows, SbkSection, useAccountProfile, useSbk,
} from "./sales-booking-shell";
import { accountOptionsOf } from "./sales-booking-step1";
import { SbkReportCards } from "./sales-booking-report-cards";

// the tab each step lives on
const TABS = ["booking", "goods", "shipping", "reports_tab", "report"];
const PROCESS = ["sbk.proc_booking", "sbk.proc_goods", "sbk.proc_shipping", "sbk.proc_review", "sbk.proc_verify"];

export function SalesBookingProcessStatus({ lang, current, savedSteps = [], canOpen, onOpen }) {
  const s = useSbk(lang);
  return (
    <ol data-testid="sbk-process-status" className="space-y-1">
      {PROCESS.map((key, index) => {
        const n = index + 1;
        const done = savedSteps.includes(n) && n !== current;
        const active = n === current;
        const open = !active && onOpen && canOpen?.(TABS[index]);
        const Row = open ? "button" : "span";
        return (
          <li key={key} aria-current={active ? "step" : undefined}>
            <Row {...(open ? { type: "button", onClick: () => onOpen(TABS[index]) } : {})}
              className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-xs", open && "hover:bg-slate-50 dark:hover:bg-slate-800", active && "bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/40 dark:text-blue-200")}>
            <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
              done ? "bg-emerald-600 text-white" : active ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
              {done ? <Check className="h-3 w-3" aria-label={s("sbk.saved")} /> : n}
            </span>
            {n}. {s(key)}
            </Row>
          </li>
        );
      })}
    </ol>
  );
}

// notifyPartyName is what the loading papers and the contract read
const NO_PARTY = { notifyPartyAccountNo: "", notifyParty: "", notifyPartyName: "", notifyPartyPhone: "", notifyPartyEmail: "", notifyPartyAddress: "" };

/** Notify party: No, or Yes and one of our own accounts; its name, phone, email and address come from that account. */
function NotifyParty({ lang, form, setForm, dbAccounts, readOnly, hasParty }) {
  const s = useSbk(lang);
  const code = form.notifyPartyAccountNo || "";
  const profile = useAccountProfile(code, lang);
  const options = React.useMemo(() => accountOptionsOf(dbAccounts), [dbAccounts]);
  const pick = (value) => {
    const acc = options.find((o) => o.value === value)?.rawAccount;
    const name = acc ? acc.companyName || acc.accountName || acc.name || "" : "";
    setForm((p) => ({ ...p, ...NO_PARTY, ...(acc ? { notifyPartyAccountNo: acc.accountCode || acc.code || "", notifyParty: name, notifyPartyName: name,
      notifyPartyPhone: acc.mobile || acc.phone || "", notifyPartyEmail: acc.email || "", notifyPartyAddress: acc.address || "" } : {}) }));
  };
  // the account's own profile (linked company first) completes what the account list does not carry
  React.useEffect(() => {
    if (readOnly || profile.status !== "ok" || profile.code !== code) return;
    const { account, company } = profile;
    const name = company?.name || account?.name;
    const full = { notifyParty: name, notifyPartyName: name, notifyPartyPhone: company?.phone || account?.phone, notifyPartyEmail: company?.email || account?.email, notifyPartyAddress: company?.address || account?.address };
    setForm((p) => {
      if (p.notifyPartyAccountNo !== code) return p;
      const patch = Object.fromEntries(Object.entries(full).filter(([key, value]) => value && p[key] !== value));
      return Object.keys(patch).length ? { ...p, ...patch } : p;
    });
  }, [profile, code, readOnly, setForm]);
  return (
    <>
      <div role="group" aria-label={s("sbk.notify_question")} className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-xs font-semibold text-slate-800 dark:text-slate-100">{s("sbk.notify_question")}</span>
        {[["yes", true, "common.yes"], ["no", false, "common.no"]].map(([value, on, key]) => (
          <button key={value} type="button" data-testid={`sbk-notify-${value}`} aria-pressed={hasParty === on} disabled={readOnly}
            onClick={() => setForm((p) => ({ ...p, notifyPartyNeeded: value, ...(on ? {} : NO_PARTY) }))}
            className={cn("h-9 w-20 rounded-lg border text-xs font-bold disabled:opacity-60", hasParty === on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100")}>
            {t(lang, key)}
          </button>
        ))}
      </div>
      {hasParty && (
        <>
          <SbkField label={s("sbk.party_account")} required>
            <div data-testid="sbk-notify-picker">
              <SearchSelect value={code} onValueChange={pick} options={options} disabled={readOnly} placeholder={s("sbk.search_party_ph")} accountCards />
            </div>
          </SbkField>
          <div data-testid="sbk-notify-details" className="-mx-3 bg-blue-50/70 px-3 py-2 dark:bg-blue-950/30">
            <SbkRows narrow rows={[[s("sbk.party_name"), form.notifyParty, { strong: true }], [s("sbk.phone"), form.notifyPartyPhone], [s("sbk.email"), form.notifyPartyEmail], [s("sbk.address"), form.notifyPartyAddress]]} />
          </div>
        </>
      )}
    </>
  );
}

export function SalesBookingStep4({
  form, setForm, goodsEntries = [], lang = "en", onNext, onBack, onSaveDraft, onPrint, onDownloadPdf,
  stepHeader, savedSteps = [], dbAccounts = [], canOpenStep, onOpenStep, busy = false, readOnly = false, reportsReadOnly = readOnly, saved = null,
}) {
  const s = useSbk(lang);
  const set = (key, value) => setForm((p) => ({ ...p, [key]: value }));
  const hasParty = form.notifyPartyNeeded ? form.notifyPartyNeeded === "yes" : Boolean(form.notifyParty);
  const textArea = "w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950";

  const left = (
    <>
      <SbkPanelTitle icon={ClipboardCheck}>{s("sbk.panel_review")}</SbkPanelTitle>
      <SbkSection icon={MapPin} tone="indigo">{s("sbk.process_status")}</SbkSection>
      <SalesBookingProcessStatus lang={lang} current={4} savedSteps={savedSteps} canOpen={canOpenStep} onOpen={onOpenStep} />

      <SbkSection icon={Bell} tone="green">{s("sbk.notify_party")}</SbkSection>
      <NotifyParty lang={lang} form={form} setForm={setForm} dbAccounts={dbAccounts} readOnly={readOnly} hasParty={hasParty} />
      {hasParty && (
        <SbkField label={s("sbk.notify_party_report")} htmlFor="sbk-notify-report">
          <textarea id="sbk-notify-report" rows={2} value={form.notifyPartyReport || ""} readOnly={reportsReadOnly} placeholder={s("sbk.notify_report_ph")} onChange={(e) => set("notifyPartyReport", e.target.value)} className={textArea} />
        </SbkField>
      )}

      <SbkSection icon={NotebookPen} tone="purple">{s("sbk.final_sales_remarks")}</SbkSection>
      <textarea aria-label={s("sbk.final_sales_remarks")} rows={3} value={form.salesReportRemarks || ""} readOnly={reportsReadOnly} placeholder={s("sbk.final_remarks_ph")}
        onChange={(e) => set("salesReportRemarks", e.target.value)} className={textArea} />

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onBack} className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s("sbk.back_step3")}
        </button>
        <button type="button" data-testid="sbk-next" disabled={busy} onClick={onNext} className="inline-flex h-10 items-center justify-center gap-1 rounded-lg bg-blue-700 px-2 text-sm font-semibold text-white shadow hover:bg-blue-800 disabled:opacity-50">
          {s("sbk.next_final_report")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </>
  );

  return (
    <SbkFrame testId="sbk-step-4" step={4} lang={lang} goodsEntries={goodsEntries} left={left} header={stepHeader}>
      {/* after the transfer the notify party is fixed, but an administrator still writes the reports */}
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} bottom={(
        <SbkReportCards form={form} goodsEntries={goodsEntries} lang={lang} setField={set} onSave={onSaveDraft} readOnly={reportsReadOnly} busy={busy} notice={saved} onPrint={onPrint} onDownloadPdf={onDownloadPdf} />
      )} />
    </SbkFrame>
  );
}
