"use client";

import React from "react";
import { Loader2, Save } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { BillReportLibraryPicker } from "@/components/reports/bill-report-library-picker";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { BillReportKind } from "@/lib/reports/bill-report-library";

/** One report of a bill opened large: read it, write it, pick a saved text with the pencil and save. Purchase and sales bookings. */
export function ReportTextWindow({ lang, title, kind, value, suggestion, placeholder, limit = 5000, readOnly = false, saving = false, notice, facts, onChange, onSave, onClose }: {
  lang: string;
  title: string;
  kind: BillReportKind;
  value: string;
  /** the text made from the bill's own figures, shown until something is written */
  suggestion?: string;
  placeholder?: string;
  limit?: number;
  readOnly?: boolean;
  saving?: boolean;
  notice?: { ok: boolean; text: string } | null;
  facts?: React.ReactNode;
  onChange?: (value: string) => void;
  onSave?: () => void;
  onClose: () => void;
}) {
  const s = useErpScreen("pbrep", lang);
  return (
    <SimpleModal title={title} onClose={onClose} className="max-w-3xl">
      <div dir={s.dir} data-testid="report-window" className="space-y-3">
        {facts ? <div className="grid gap-x-6 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2">{facts}</div> : null}
        {readOnly ? (
          <p dir="auto" data-testid="report-window-text" className="min-h-40 whitespace-pre-wrap break-words rounded-lg border border-slate-200 p-3 text-sm leading-relaxed text-slate-900 dark:border-slate-700 dark:text-slate-100">{value.trim() || suggestion || "—"}</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex justify-end"><BillReportLibraryPicker className="relative" variant="icon" kind={kind} lang={lang} suggestion={suggestion} onPick={(text) => onChange?.(text)} /></div>
              <textarea autoFocus dir="auto" rows={12} maxLength={limit} value={value} placeholder={suggestion ?? placeholder} aria-label={title} data-testid="report-window-input"
                onChange={(e) => onChange?.(e.target.value)}
                className="w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:text-sm" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{s.t("characters_count", "Characters")}: <bdi dir="ltr">{value.length.toLocaleString("en-US")} / {limit.toLocaleString("en-US")}</bdi></span>
              {notice && <span role="status" className={notice.ok ? "text-sm font-bold text-emerald-700 dark:text-emerald-300" : "text-sm font-bold text-rose-700 dark:text-rose-300"}>{notice.text}</span>}
              <button type="button" data-testid="report-window-save" disabled={saving} onClick={onSave} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{s.t("save_report", "Save report")}
              </button>
            </div>
          </>
        )}
      </div>
    </SimpleModal>
  );
}
