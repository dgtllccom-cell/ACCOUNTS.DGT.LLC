"use client";

import React from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

export const GMAIL_PAGE_SIZES = [25, 50, 100] as const;

/**
 * Gmail-style pager: "Rows [25 v]  1–25 of 75  <  >".
 * Design only: the parent owns the page state and slices its own rows.
 */
export function GmailPagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  className
}: {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  className?: string;
}) {
  const lang = useActiveLanguage();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 0), pageCount - 1);
  const from = total === 0 ? 0 : safePage * pageSize + 1;
  const to = Math.min(total, (safePage + 1) * pageSize);
  const arrow =
    "inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <div className={cn("no-print flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400", className)}>
      <span>{t(lang, "ds.rows", "Rows")}</span>
      <select
        value={pageSize}
        onChange={(e) => onPageSizeChange(Number(e.target.value))}
        className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        aria-label={t(lang, "ds.rows", "Rows")}
      >
        {GMAIL_PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
      <span className="whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-200" dir="ltr">
        {from}–{to} {t(lang, "ds.of", "of")} {total}
      </span>
      <button
        type="button"
        className={arrow}
        disabled={safePage <= 0}
        onClick={() => onPageChange(safePage - 1)}
        aria-label={t(lang, "common.previous_page", "Previous page")}
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
      </button>
      <button
        type="button"
        className={arrow}
        disabled={safePage >= pageCount - 1}
        onClick={() => onPageChange(safePage + 1)}
        aria-label={t(lang, "common.next_page", "Next page")}
      >
        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
      </button>
    </div>
  );
}
