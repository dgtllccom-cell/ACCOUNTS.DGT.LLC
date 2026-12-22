"use client";

import React, { useState } from "react";
import { Eye, Loader2, Pencil, Save } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { BillReportLibraryPicker } from "@/components/reports/bill-report-library-picker";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { BillReportKind } from "@/lib/reports/bill-report-library";

/** One report of a bill opened large: read it, write it, pick a saved text with the pencil and save. Purchase and sales bookings. */
export function ReportTextWindow({ lang, title, kind, value, suggestion, placeholder, limit = 5000, readOnly = false, saving = false, notice, facts, large = false, onChange, onSave, onClose }: {
  lang: string;
  /** wide window that opens to READ the report, with an Edit button inside (Purchase Booking Step 4) */
  large?: boolean;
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
  // Opens large to READ the report; the Edit button inside turns it into the writing box.
  const [editing, setEditing] = useState(!large);
  return (
    <SimpleModal title={title} onClose={onClose} className={large ? "max-w-6xl" : "max-w-3xl"}>
      <div dir={s.dir} data-testid="report-window" className="space-y-3">
        {facts ? <div className="grid gap-x-6 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2">{facts}</div> : null}
        {readOnly || !editing ? (
          <div className="space-y-2">
            {!readOnly && large && (
              <div className="flex justify-end">
                <button type="button" data-testid="report-window-edit" onClick={() => setEditing(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800">
                  <Pencil className="h-4 w-4" />{s.t("edit_report", "Edit")}
                </button>
              </div>
            )}
            <p dir="auto" data-testid="report-window-text" className={large ? "min-h-[50vh] whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white p-4 text-base leading-loose text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" : "min-h-40 whitespace-pre-wrap break-words rounded-lg border border-slate-200 p-3 text-sm leading-relaxed text-slate-900 dark:border-slate-700 dark:text-slate-100"}>{value.trim() || suggestion || "—"}</p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-end gap-2">
                {large && <button type="button" data-testid="report-window-view" onClick={() => setEditing(false)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Eye className="h-3.5 w-3.5" />{s.t("view_report", "View")}
                </button>}
                <BillReportLibraryPicker className="relative" variant="icon" kind={kind} lang={lang} suggestion={suggestion} onPick={(text) => onChange?.(text)} />
              </div>
              <textarea autoFocus dir="auto" rows={large ? 20 : 12} maxLength={limit} value={value} placeholder={suggestion ?? placeholder} aria-label={title} data-testid="report-window-input"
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
