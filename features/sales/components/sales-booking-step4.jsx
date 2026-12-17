"use client";

import React from "react";
import { Bell, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileText, MapPin, NotebookPen, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SbkCard, SbkField, SbkFrame, SbkPanelTitle, SbkReportBox, SbkRightSide, SbkSection, sbkInput, useSbk,
} from "./sales-booking-shell";

const PROCESS = ["sbk.proc_booking", "sbk.proc_goods", "sbk.proc_shipping", "sbk.proc_review", "sbk.proc_verify"];

export function SalesBookingProcessStatus({ lang, current, savedSteps = [] }) {
  const s = useSbk(lang);
  return (
    <ol data-testid="sbk-process-status" className="space-y-1">
      {PROCESS.map((key, index) => {
        const n = index + 1;
        const done = savedSteps.includes(n) && n !== current;
        const active = n === current;
        return (
          <li key={key} aria-current={active ? "step" : undefined}
            className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", active && "bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/40 dark:text-blue-200")}>
            <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
              done ? "bg-emerald-600 text-white" : active ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300")}>
              {done ? <Check className="h-3 w-3" aria-label={s("sbk.saved")} /> : n}
            </span>
            {n}. {s(key)}
          </li>
        );
      })}
    </ol>
  );
}

export function SalesBookingStep4({
  form, setForm, goodsEntries = [], lang = "en", onNext, onBack, onSaveDraft, onPrint, onDownloadPdf,
  stepHeader, savedSteps = [], busy = false, readOnly = false, reportsReadOnly = readOnly, saved = null,
}) {
  const s = useSbk(lang);
  const set = (key, value) => setForm((p) => ({ ...p, [key]: value }));
  const textArea = "w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-base outline-none focus:border-blue-500 sm:text-xs dark:border-slate-700 dark:bg-slate-950";

  const left = (
    <>
      <SbkPanelTitle icon={ClipboardCheck}>{s("sbk.panel_review")}</SbkPanelTitle>
      <SbkSection icon={MapPin} tone="indigo">{s("sbk.process_status")}</SbkSection>
      <SalesBookingProcessStatus lang={lang} current={4} savedSteps={savedSteps} />

      <SbkSection icon={Bell} tone="green">{s("sbk.notify_party")}</SbkSection>
      <SbkField label={s("sbk.party_name")} htmlFor="sbk-notify-name">
        <input id="sbk-notify-name" value={form.notifyParty || ""} readOnly={readOnly} placeholder={s("sbk.party_name_ph")} onChange={(e) => set("notifyParty", e.target.value)} className={sbkInput} />
      </SbkField>
      <div className="grid grid-cols-2 gap-2">
        <SbkField label={s("sbk.phone")} htmlFor="sbk-notify-phone">
          <input id="sbk-notify-phone" type="tel" dir="ltr" value={form.notifyPartyPhone || ""} readOnly={readOnly} placeholder="+000 ..." onChange={(e) => set("notifyPartyPhone", e.target.value)} className={sbkInput} />
        </SbkField>
        <SbkField label={s("sbk.email")} htmlFor="sbk-notify-email">
          <input id="sbk-notify-email" type="email" dir="ltr" value={form.notifyPartyEmail || ""} readOnly={readOnly} placeholder="name@company.com" onChange={(e) => set("notifyPartyEmail", e.target.value)} className={sbkInput} />
        </SbkField>
      </div>
      <SbkField label={s("sbk.address")} htmlFor="sbk-notify-address">
        <textarea id="sbk-notify-address" rows={2} value={form.notifyPartyAddress || ""} readOnly={readOnly} placeholder={s("sbk.address_ph")} onChange={(e) => set("notifyPartyAddress", e.target.value)} className={textArea} />
      </SbkField>
      <SbkField label={s("sbk.notify_party_report")} htmlFor="sbk-notify-report">
        <textarea id="sbk-notify-report" rows={2} value={form.notifyPartyReport || ""} readOnly={reportsReadOnly} placeholder={s("sbk.notify_report_ph")} onChange={(e) => set("notifyPartyReport", e.target.value)} className={textArea} />
      </SbkField>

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

  // after the transfer the notify party is fixed, but an administrator still writes the reports
  const reports = { mode: reportsReadOnly ? "view" : "edit", setField: set, onSave: onSaveDraft, busy, saved };
  const btn = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

  return (
    <SbkFrame testId="sbk-step-4" left={left} header={stepHeader}>
      <SbkRightSide form={form} goodsEntries={goodsEntries} lang={lang} reports={reports}>
        <SbkCard testId="sbk-final-booking-report" title={s("sbk.final_booking_report")} icon={FileText} tone="amber">
          <SbkReportBox lang={lang} value={form.finalBookingReport} rows={4} readOnly={reportsReadOnly} saved={saved} placeholder={s("sbk.goods_report_long_ph")}
            onChange={(value) => set("finalBookingReport", value)} onSave={onSaveDraft} busy={busy} saveLabel={s("sbk.save_report")}
            extraButtons={<>
              <button type="button" onClick={onPrint} className={btn}><Printer className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.print")}</button>
              <button type="button" onClick={onDownloadPdf} className={btn}><Download className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.download_pdf")}</button>
            </>} />
        </SbkCard>
      </SbkRightSide>
    </SbkFrame>
  );
}
