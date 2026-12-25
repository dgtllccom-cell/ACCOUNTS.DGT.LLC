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
import { DemoChip, DemoListBar } from "@/components/design/demo-kit";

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
  // Demo kit list bar (owner-approved 25 Dec 2026): gradient bar · title · count · chips · search · pager.
  return (
    <DemoListBar title={title} count={count} countLabel={countLabel} className={className}>
      {chips && chips.length > 0 && chips.map((c) => (
        <DemoChip key={c.key} on={c.on} onClick={c.onClick}>
          {c.dot ? <i className={cn("h-1.5 w-1.5 rounded-full", c.dot)} /> : null}
          {c.label}{c.count !== undefined ? <span className={c.on ? "text-slate-500" : "text-white/70"}>{c.count}</span> : null}
        </DemoChip>
      ))}
      {onSearch && (
        <label className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={search ?? ""} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder}
            className="h-[30px] w-44 rounded-full border-0 bg-white ps-8 pe-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-white/60 sm:w-56" />
        </label>
      )}
      {pager && (
        <div className="rounded-full bg-white px-2 text-slate-700">
          <GmailPagination total={count} page={pager.page} pageSize={pager.pageSize} onPageChange={pager.onPageChange} onPageSizeChange={pager.onPageSizeChange} />
        </div>
      )}
    </DemoListBar>
  );
}
