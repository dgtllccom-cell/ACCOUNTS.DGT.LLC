"use client";

import { cn } from "@/lib/utils";
import { postingBookName, postingTypeLabel, type PostingView } from "@/lib/roznamcha/posting-view";

/** Short book name: B/R, BK/R, C/R; the full name stands in the tooltip. */
export function PostingBookCell({ view, lang }: { view: PostingView; lang: string }) {
  return <b dir="ltr" data-testid="posting-book" title={postingBookName(view, lang)} className="font-bold text-slate-900 dark:text-slate-100">{view.book}</b>;
}

/** Bill type or payment way, with the bank's name under a bank payment. */
export function PostingTypeCell({ view, lang, fallback }: { view: PostingView; lang: string; fallback?: string }) {
  const label = postingTypeLabel(view, lang) ?? fallback;
  if (!label) return <>—</>;
  return (
    <span data-testid="posting-type">
      <span className={cn("inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold",
        view.kind === "payment" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : view.kind === "bill" ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300")}>{label}</span>
      {view.bank ? <bdi className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-400">{view.bank}</bdi> : null}
    </span>
  );
}

export function PostingDetailsCell({ lines, fallback }: { lines: string[]; fallback?: string | null }) {
  if (!lines.length) return <span className="whitespace-pre-line break-words">{fallback || "—"}</span>;
  return (
    <span data-testid="posting-details">
      {lines.map((line, i) => <bdi key={line} className={cn("block", i === 0 && "font-semibold text-slate-900 dark:text-slate-100")}>{line}</bdi>)}
    </span>
  );
}
