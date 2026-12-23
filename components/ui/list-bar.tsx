"use client";

import React from "react";

/**
 * The bar above a register table (owner-approved demo design, Dec 2026): the list's name and record count,
 * optional quick chips, optional search and the Gmail-style pager — one line, nothing nested.
 * Presentation only: every control is wired to the page's own existing state.
 */
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { cn } from "@/lib/utils";

export type ListBarChip = { key: string; label: ReactNode; count?: number; on: boolean; onClick: () => void; dot?: string };

export function ListBar({ title, count, countLabel, chips, search, onSearch, searchPlaceholder, pager, className }: {
  title: ReactNode;
  count: number;
  countLabel?: string;
  chips?: ListBarChip[];
  search?: string;
  onSearch?: (v: string) => void;
  searchPlaceholder?: string;
  pager?: { page: number; pageSize: number; onPageChange: (p: number) => void; onPageSizeChange: (n: number) => void };
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800", className)}>
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-slate-100">{title}</h2>
      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">{count}{countLabel ? ` ${countLabel}` : ""}</span>
      {chips && chips.length > 0 && (
        <div className="flex flex-wrap gap-1 rounded-full bg-slate-100 p-0.5 dark:bg-slate-800">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={c.onClick} aria-pressed={c.on}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold transition",
                c.on ? "bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300" : "text-slate-600 hover:text-slate-900 dark:text-slate-300")}>
              {c.dot ? <i className={cn("h-1.5 w-1.5 rounded-full", c.dot)} /> : null}
              {c.label}{c.count !== undefined ? <span className="text-slate-400">{c.count}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {onSearch && (
          <label className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={search ?? ""} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder}
              className="h-8 w-44 rounded-full border border-slate-200 bg-white ps-8 pe-3 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 sm:w-56" />
          </label>
        )}
        {pager && <GmailPagination total={count} page={pager.page} pageSize={pager.pageSize} onPageChange={pager.onPageChange} onPageSizeChange={pager.onPageSizeChange} />}
      </div>
    </div>
  );
}
