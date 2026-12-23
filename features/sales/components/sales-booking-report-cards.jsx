"use client";

/** Step 4: the four written reports of a sales booking, laid out like Purchase Booking Step 4 (facts · saved texts · Save / Open / Clear). */
import React, { useRef, useState } from "react";
import { Bold, Boxes, CheckCircle2, CreditCard, Download, Eye, FileText, Italic, Link2, List, ListOrdered, Loader2, Maximize2, Printer, Save, Trash2, Truck, Underline } from "lucide-react";
import { BillReportLibraryPicker, keepBillReportText } from "@/components/reports/bill-report-library-picker";
import { ReportTextWindow } from "@/components/reports/report-text-window";
import { bkCardClass } from "@/components/booking/booking-ui";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { SbkCard, SbkRows, goodsSummaryRows, paymentRows, shippingFactRows, useSbk } from "./sales-booking-shell";

const plainBtn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const saveBtn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50";
const boxClass = "w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-base leading-relaxed text-slate-900 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-75 sm:text-[13px] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

const FIELDS = [
  { field: "loadingReport", kind: "loading", title: "sbk.loading_report", ph: "sbk.loading_report_ph", icon: Truck, limit: 2000 },
  { field: "paymentReport", kind: "payment", title: "sbk.payment_report", ph: "sbk.payment_report_ph", icon: CreditCard, limit: 2000 },
  { field: "orderReportRemarks", kind: "goods", title: "sbk.goods_report", ph: "sbk.goods_report_ph", icon: Boxes, limit: 2000 },
  { field: "finalBookingReport", kind: "final", title: "sbk.final_booking_report", ph: "sbk.goods_report_long_ph", icon: FileText, limit: 5000 },
];

/**
 * labels ({ field: { title, ph } }), facts ({ field: rows }) and saved ({ field: text }) let Local Sales use the same cards
 * with its own names and figures; without them the cards are those of Sales Booking.
 */
export function SbkReportCards({ form, goodsEntries, lang, labels, facts: givenFacts, saved, setField, onSave, readOnly = false, busy = false, notice = null, onPrint, onDownloadPdf }) {
  const s = useSbk(lang);
  const text = (field) => String(form[field] ?? "");
  // every step is saved before the next one opens, so the texts found here are the saved ones
  const [savedText, setSavedText] = useState(() => Object.fromEntries(FIELDS.map(({ field }) => [field, text(field)])));
  const [opened, setOpened] = useState(null);
  const [wide, setWide] = useState(false);
  const finalRef = useRef(null);
  const kept = saved || savedText;
  const isSaved = (field) => Boolean(text(field).trim()) && text(field) === String(kept[field] ?? "");
  const titleOf = (def) => labels?.[def.field]?.title ?? s(def.title);
  const phOf = (def) => labels?.[def.field]?.ph ?? s(def.ph);
  // one save writes the whole booking draft, so every report of the bill is saved with it
  const save = async () => {
    const now = Object.fromEntries(FIELDS.map(({ field }) => [field, text(field)]));
    if ((await onSave?.()) === false) return;
    setSavedText(now);
    for (const { field, kind } of FIELDS) if (now[field].trim() && now[field] !== String(kept[field] ?? "")) void keepBillReportText(kind, now[field]);
  };
  const write = ({ field, limit }, value) => setField(field, value.slice(0, limit));
  const count = ({ field, limit }) => <p className="text-end text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t(lang, "pbrep.characters_count")}: <bdi>{text(field).length.toLocaleString("en-US")} / {limit.toLocaleString("en-US")}</bdi></p>;
  const picker = (def) => <BillReportLibraryPicker variant="light" kind={def.kind} lang={lang} disabled={readOnly} onPick={(value) => write(def, value)} />;
  const buttons = (def) => (
    <>
      <button type="button" data-testid={`sbk-save-${def.field}`} disabled={readOnly || busy} onClick={() => void save()} className={saveBtn}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}{t(lang, "common.save")}</button>
      <button type="button" onClick={() => setOpened(def.field)} className={plainBtn}><Eye className="h-3.5 w-3.5" aria-hidden="true" />{t(lang, "pbrep.open_report")}</button>
      <button type="button" disabled={readOnly} onClick={() => setField(def.field, "")} className={plainBtn}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />{t(lang, "pbrep.clear")}</button>
    </>
  );
  const facts = givenFacts || {
    loadingReport: shippingFactRows(form, lang),
    paymentReport: paymentRows(form, goodsEntries, lang),
    orderReportRemarks: goodsSummaryRows(form, goodsEntries, lang),
  };
  const finalDef = FIELDS[3];
  const insert = (before, after = "") => {
    const el = finalRef.current;
    const now = text("finalBookingReport");
    const from = el?.selectionStart ?? now.length, to = el?.selectionEnd ?? now.length;
    write(finalDef, `${now.slice(0, from)}${before}${now.slice(from, to)}${after}${now.slice(to)}`);
    setTimeout(() => { el?.focus(); const at = to + before.length; el?.setSelectionRange(at, at); }, 0);
  };
  const tools = [["pbrep.fmt_bold", Bold, "**", "**"], ["pbrep.fmt_italic", Italic, "*", "*"], ["pbrep.fmt_underline", Underline, "_", "_"],
    ["pbrep.fmt_bullet_list", List, "\n• "], ["pbrep.fmt_numbered_list", ListOrdered, "\n1. "], ["pbrep.fmt_link", Link2, "https://"]];
  const current = FIELDS.find((d) => d.field === opened);

  return (
    <>
      <div data-testid="sbk-report-status" className={cn(bkCardClass, "flex flex-wrap items-center gap-2 px-4 py-2")}>
        <span className="me-auto text-[13px] font-bold text-[#0b1f44] dark:text-slate-100">{t(lang, "pbrep.report_status_title")}</span>
        {FIELDS.map(({ field, title }) => (
          <span key={field} data-testid={`sbk-status-${field}`} className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold",
            isSaved(field) ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300")}>
            {isSaved(field) && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}{titleOf({ field, title })} · {t(lang, isSaved(field) ? "pbrep.badge_saved" : "pbrep.badge_not_saved")}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {FIELDS.slice(0, 3).map((def) => (
          <SbkCard key={def.field} testId={`sbk-report-${def.field}`} title={titleOf(def)} icon={def.icon} actions={picker(def)}>
            <SbkRows rows={facts[def.field]} />
            <div className="-mx-4 mt-auto space-y-2 border-t border-slate-100 px-4 pt-3 dark:border-slate-800">
              <textarea rows={5} maxLength={def.limit} value={text(def.field)} readOnly={readOnly} placeholder={phOf(def)} aria-label={titleOf(def)} onChange={(e) => write(def, e.target.value)} className={boxClass} />
              {count(def)}
              <div className="grid grid-cols-3 gap-1.5">{buttons(def)}</div>
            </div>
          </SbkCard>
        ))}
      </div>

      <SbkCard testId="sbk-final-booking-report" title={titleOf(finalDef)} icon={finalDef.icon} actions={picker(finalDef)}>
        <div className="-mx-4 -mt-3 flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50 px-3 py-1 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
          {tools.map(([label, Icon, before, after]) => (
            <button key={label} type="button" disabled={readOnly} title={t(lang, label)} aria-label={t(lang, label)} onClick={() => insert(before, after)} className="rounded p-1.5 hover:bg-slate-200 disabled:opacity-50 dark:hover:bg-slate-700"><Icon className="h-3.5 w-3.5" aria-hidden="true" /></button>
          ))}
          <button type="button" aria-pressed={wide} title={t(lang, wide ? "pbrep.fmt_collapse" : "pbrep.fmt_expand")} aria-label={t(lang, wide ? "pbrep.fmt_collapse" : "pbrep.fmt_expand")} onClick={() => setWide((v) => !v)} className="ms-auto rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700"><Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
        </div>
        <div className="flex flex-col gap-3 lg:flex-row">
          <textarea ref={finalRef} rows={wide ? 18 : 6} maxLength={finalDef.limit} value={text(finalDef.field)} readOnly={readOnly} placeholder={phOf(finalDef)} aria-label={titleOf(finalDef)} onChange={(e) => write(finalDef, e.target.value)} className={cn(boxClass, "lg:flex-1")} />
          <div className="flex shrink-0 flex-col gap-1.5 lg:w-[150px]">{count(finalDef)}{buttons(finalDef)}</div>
        </div>
      </SbkCard>

      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        {notice && <p role="status" className={cn("me-auto text-xs font-bold", notice.ok ? "text-emerald-700" : "text-red-700")}>{notice.text}</p>}
        <button type="button" onClick={onPrint} className={cn(plainBtn, "px-3")}><Printer className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.print")}</button>
        <button type="button" onClick={onDownloadPdf} className={cn(plainBtn, "px-3")}><Download className="h-3.5 w-3.5" aria-hidden="true" />{s("sbk.download_pdf")}</button>
        <button type="button" data-testid="sbk-save-all-reports" disabled={readOnly || busy} onClick={() => void save()} className={cn(saveBtn, "px-4")}><Save className="h-3.5 w-3.5" aria-hidden="true" />{t(lang, "pbrep.save_all_reports")}</button>
      </div>

      {current && <ReportTextWindow lang={lang} title={titleOf(current)} kind={current.kind} value={text(current.field)} placeholder={phOf(current)} limit={current.limit} readOnly={readOnly} saving={busy} notice={notice}
        onChange={(value) => write(current, value)} onSave={() => void save()} onClose={() => setOpened(null)} />}
    </>
  );
}
