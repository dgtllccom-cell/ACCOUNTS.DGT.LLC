"use client";

/**
 * Large "Saved Reports" modal picker for a bill report card (Loading / Payment / Goods / Final).
 * Lists all saved texts from Settings -> Bill Report Details numbered as Report 1, Report 2, Report 3...
 * Supports Use, Edit (PATCH), Add New (POST -> auto-saves to Settings), and Delete.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BookMarked, Check, Loader2, Pencil, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { BillReportEntry, BillReportKind } from "@/lib/reports/bill-report-library";
import { cn } from "@/lib/utils";

export async function fetchBillReportLibrary(kind?: BillReportKind): Promise<BillReportEntry[]> {
  const res = await fetch(`/api/erp/settings/bill-report-library${kind ? `?kind=${kind}` : ""}`, { cache: "no-store", credentials: "same-origin" });
  const json = await res.json().catch(() => ({}));
  return Array.isArray(json?.data?.entries) ? json.data.entries : [];
}

/** Keep a saved report text for reuse. Never throws — the bill's own save already succeeded. */
export async function keepBillReportText(kind: BillReportKind, text: string): Promise<void> {
  const value = String(text ?? "").trim();
  if (!value) return;
  try {
    await fetch("/api/erp/settings/bill-report-library", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, text: value }),
    });
  } catch {
    /* library is a convenience; ignore */
  }
}

export function BillReportLibraryPicker({ kind, lang, disabled, onPick, className, variant = "onColor", suggestion }: {
  kind: BillReportKind;
  lang?: string | null;
  disabled?: boolean;
  onPick: (text: string) => void;
  className?: string;
  /** "onColor" for a coloured card header, "light" on a white background, "icon" = the card's pencil button. */
  variant?: "onColor" | "light" | "icon";
  /** The automatic text built from the bill, offered first in the list. */
  suggestion?: string;
}) {
  const s = useErpScreen("brl", lang);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<BillReportEntry[]>([]);
  const [query, setQuery] = useState("");

  // Add New Report state
  const [addingNew, setAddingNew] = useState(false);
  const [newText, setNewText] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  // Edit Existing Report state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = kind === "loading"
        ? (await fetchBillReportLibrary()).filter((e) => e.kind === "loading" || e.kind === "receiving")
        : await fetchBillReportLibrary(kind);
      setEntries(list);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    if (!open) return;
    void loadEntries();
  }, [open, loadEntries]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? entries.filter((e) => e.text.toLowerCase().includes(q)) : entries;
  }, [entries, query]);

  const handleCreateNew = async (alsoUse: boolean) => {
    const clean = newText.trim();
    if (!clean) return;
    setSavingNew(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/erp/settings/bill-report-library", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, text: clean }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || s.t("err_save", "Failed to save report"));
      setNewText("");
      setAddingNew(false);
      await loadEntries();
      if (alsoUse) {
        onPick(clean);
        setOpen(false);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    const clean = editText.trim();
    if (!clean) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/erp/settings/bill-report-library", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, text: clean }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || s.t("err_save", "Failed to update report"));
      setEditingId(null);
      setEditText("");
      await loadEntries();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/erp/settings/bill-report-library?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || s.t("err_delete", "Failed to remove report"));
      await loadEntries();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className={cn("relative", className)}>
      {variant === "icon" ? (
        <button
          type="button"
          disabled={disabled}
          data-testid={`brl-pencil-${kind}`}
          onClick={() => setOpen(true)}
          title={s.t("saved_texts_hint", "Pick a text saved earlier on any bill")}
          className="rounded p-1 text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          data-testid={`brl-open-${kind}`}
          onClick={() => setOpen(true)}
          title={s.t("saved_texts_hint", "Pick a text saved earlier on any bill")}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-md px-2 text-[10px] font-bold transition disabled:opacity-50",
            variant === "light"
              ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              : "bg-white/20 text-white hover:bg-white/30"
          )}
        >
          <BookMarked className="h-3 w-3" /> {s.t("saved_texts", "Saved texts")}
        </button>
      )}

      {open && (
        <div
          dir={s.dir}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-6 backdrop-blur-[1px]"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <BookMarked className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-white">
                  {s.t("saved_texts", "Saved texts")}
                </h3>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  {entries.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setAddingNew((v) => !v); setErrorMsg(null); }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {s.t("btn_add_new", "Add New Report")}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Search Bar */}
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={s.t("search", "Search saved texts")}
                className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
            </div>

            {/* Error Banner */}
            {errorMsg && (
              <div className="mx-5 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Body */}
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {/* Add New Report Composer */}
              {addingNew && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
                  <div className="mb-2 text-xs font-black text-blue-900 dark:text-blue-200">
                    {s.t("new_report_title", "New Saved Report (Auto-saved to Settings)")}
                  </div>
                  <textarea
                    rows={4}
                    autoFocus
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    placeholder={s.t("new_report_ph", "Write your report text here...")}
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs leading-relaxed outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingNew}
                      onClick={() => { setAddingNew(false); setNewText(""); }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                    >
                      {s.t("btn_cancel", "Cancel")}
                    </button>
                    <button
                      type="button"
                      disabled={savingNew || !newText.trim()}
                      onClick={() => void handleCreateNew(false)}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      {savingNew ? s.t("saving", "Saving...") : s.t("btn_save_only", "Save to Library")}
                    </button>
                    <button
                      type="button"
                      disabled={savingNew || !newText.trim()}
                      onClick={() => void handleCreateNew(true)}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingNew ? s.t("saving", "Saving...") : s.t("btn_save_and_use", "Save & Use")}
                    </button>
                  </div>
                </div>
              )}

              {/* Auto Text From This Bill */}
              {suggestion && suggestion.trim() && !query.trim() && (
                <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/20">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-black text-indigo-700 dark:text-indigo-300">
                      <Sparkles className="h-3.5 w-3.5" /> {s.t("auto_text", "Auto text from this bill")}
                    </span>
                    <button
                      type="button"
                      onClick={() => { onPick(suggestion); setOpen(false); }}
                      className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                    >
                      {s.t("btn_use", "Use")}
                    </button>
                  </div>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">{suggestion}</p>
                </div>
              )}

              {/* Numbered Saved Reports List (Report 1, Report 2, Report 3...) */}
              {loading ? (
                <p className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading…")}
                </p>
              ) : shown.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  {s.t("empty", "No saved texts yet. A text is kept here when you save a report.")}
                </p>
              ) : (
                shown.map((e, idx) => {
                  const isEditing = editingId === e.id;
                  return (
                    <div
                      key={e.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs transition hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-black text-white dark:bg-blue-600">
                            {s.t("report_num", "Report")} {idx + 1}
                          </span>
                          {e.createdByName && (
                            <span className="text-[11px] text-slate-400">{e.createdByName}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {!isEditing && (
                            <>
                              <button
                                type="button"
                                onClick={() => { onPick(e.text); setOpen(false); }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                              >
                                <Check className="h-3 w-3" /> {s.t("btn_use", "Use")}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingId(e.id); setEditText(e.text); setErrorMsg(null); }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                              >
                                <Pencil className="h-3 w-3" /> {s.t("btn_edit", "Edit")}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(e.id)}
                                className="inline-flex items-center rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/30"
                                title={s.t("btn_delete", "Delete")}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div>
                          <textarea
                            rows={4}
                            autoFocus
                            value={editText}
                            onChange={(e2) => setEditText(e2.target.value)}
                            className="w-full rounded-xl border border-blue-400 bg-white p-2.5 text-xs leading-relaxed outline-none dark:border-blue-700 dark:bg-slate-950"
                          />
                          <div className="mt-2 flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => { setEditingId(null); setEditText(""); }}
                              className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100"
                            >
                              {s.t("btn_cancel", "Cancel")}
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit || !editText.trim()}
                              onClick={() => void handleSaveEdit(e.id)}
                              className="rounded-lg bg-blue-600 px-3.5 py-1 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              {savingEdit ? s.t("saving", "Saving...") : s.t("btn_save", "Save")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">{e.text}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
