"use client";

/**
 * "Saved texts" picker for a bill report card (Loading / Payment / Goods / Final). Lists the texts kept in
 * Settings → Bill Report Details for that report type; picking one fills the card. `keepBillReportText` stores a
 * saved card text in the library so it can be reused on any other bill.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, Loader2, Pencil, Search, Sparkles } from "lucide-react";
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
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    // The Loading report covers loading → receiving, so its list holds both kinds' saved texts.
    (kind === "loading"
      ? fetchBillReportLibrary().then((list) => list.filter((e) => e.kind === "loading" || e.kind === "receiving"))
      : fetchBillReportLibrary(kind)).then((list) => { if (alive) setEntries(list); }).finally(() => { if (alive) setLoading(false); });
    const onDoc = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => { alive = false; document.removeEventListener("mousedown", onDoc); };
  }, [open, kind]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? entries.filter((e) => e.text.toLowerCase().includes(q)) : entries;
  }, [entries, query]);

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      {variant === "icon" ? (
        <button
          type="button"
          disabled={disabled}
          data-testid={`brl-pencil-${kind}`}
          onClick={() => setOpen((v) => !v)}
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
        onClick={() => setOpen((v) => !v)}
        title={s.t("saved_texts_hint", "Pick a text saved earlier on any bill")}
        className={cn("inline-flex h-6 items-center gap-1 rounded-md px-2 text-[10px] font-bold transition disabled:opacity-50",
          variant === "light" ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" : "bg-white/20 text-white hover:bg-white/30")}
      >
        <BookMarked className="h-3 w-3" /> {s.t("saved_texts", "Saved texts")}
      </button>
      )}
      {open && (
        <div dir={s.dir} className="absolute end-0 top-full z-40 mt-1 w-80 max-w-[85vw] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-2.5 py-2 dark:border-slate-800">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={s.t("search", "Search saved texts")}
              className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
            />
          </div>
          <div className="max-h-64 overflow-y-auto p-1.5">
            {suggestion && suggestion.trim() && !query.trim() && (
              <button
                type="button"
                onClick={() => { onPick(suggestion); setOpen(false); }}
                className="mb-1 block w-full rounded-lg border border-dashed border-indigo-200 px-2.5 py-2 text-start text-[11px] leading-relaxed hover:bg-indigo-50 dark:border-indigo-900 dark:hover:bg-slate-800"
              >
                <span className="mb-0.5 flex items-center gap-1 text-[10px] font-bold text-indigo-600"><Sparkles className="h-3 w-3" /> {s.t("auto_text", "Auto text from this bill")}</span>
                <span className="line-clamp-2 whitespace-pre-line text-slate-600 dark:text-slate-300">{suggestion}</span>
              </button>
            )}
            {loading ? (
              <p className="flex items-center justify-center gap-1.5 p-4 text-[11px] text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {s.t("loading", "Loading…")}</p>
            ) : shown.length === 0 ? (
              <p className="p-4 text-center text-[11px] text-slate-500">{s.t("empty", "No saved texts yet. A text is kept here when you save a report.")}</p>
            ) : (
              shown.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => { onPick(e.text); setOpen(false); }}
                  className="block w-full rounded-lg px-2.5 py-2 text-start text-[11px] leading-relaxed hover:bg-blue-50 dark:hover:bg-slate-800"
                >
                  <span className="line-clamp-3 whitespace-pre-line">{e.text}</span>
                  {e.createdByName && <span className="mt-0.5 block text-[10px] text-slate-400">{e.createdByName}</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
