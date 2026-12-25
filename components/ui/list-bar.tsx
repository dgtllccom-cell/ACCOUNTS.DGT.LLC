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
  // Demo design (25 Dec 2026): the same gradient bar as the register pages; the pager keeps its own white pill.
  return (
    <div className={cn("flex flex-wrap items-center gap-2.5 px-4 py-2 text-white", className)} style={{ backgroundImage: "linear-gradient(120deg, #1e1b4b, #2563eb)" }}>
      <h2 className="m-0 text-sm font-extrabold uppercase tracking-[0.02em] text-white">{title}</h2>
      <span className="rounded-full bg-white px-[9px] py-0.5 text-[11px] font-extrabold text-indigo-800">{count}{countLabel ? ` ${countLabel}` : ""}</span>
      {chips && chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={c.onClick} aria-pressed={c.on}
              className={cn("inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition cursor-pointer",
                c.on ? "border-white bg-white text-indigo-950" : "border-white/35 bg-white/[0.08] text-white hover:bg-white/20")}>
              {c.dot ? <i className={cn("h-1.5 w-1.5 rounded-full", c.dot)} /> : null}
              {c.label}{c.count !== undefined ? <em className="not-italic opacity-75">{c.count}</em> : null}
            </button>
          ))}
        </div>
      )}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {onSearch && (
          <label className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input value={search ?? ""} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder}
              className="h-8 w-44 rounded-[9px] border-0 bg-white ps-8 pe-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-white/60 sm:w-56" />
          </label>
        )}
        {pager && <div className="rounded-full bg-white px-1.5 text-slate-900"><GmailPagination total={count} page={pager.page} pageSize={pager.pageSize} onPageChange={pager.onPageChange} onPageSizeChange={pager.onPageSizeChange} /></div>}
      </div>
    </div>
  );
}
