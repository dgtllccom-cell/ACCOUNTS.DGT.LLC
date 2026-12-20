"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpDown, Check, LayoutGrid, List, MoreVertical } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const triggerClass =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";
const panelClass =
  "absolute end-0 top-full z-50 mt-1 min-w-[12rem] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900";
const itemClass =
  "flex w-full items-center gap-2 px-3 py-1.5 text-start text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800";

export type PageMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
};

/** The single 3-dot "Actions" menu: Print, PDF, Export, View live here, never as loose buttons. */
export function PageActionsMenu({ items }: { items: PageMenuItem[] }) {
  const lang = useActiveLanguage();
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  return (
    <div ref={ref} className="no-print relative">
      <button type="button" className={triggerClass} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        <MoreVertical className="h-3.5 w-3.5" />
        {t(lang, "common.actions", "Actions")}
      </button>
      {open && (
        <div role="menu" className={panelClass}>
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={itemClass}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type SortOption = { key: string; label: string };

/** Sort menu with the Grid / List toggle inside it. */
export function PageSortMenu({
  options,
  value,
  onChange,
  view,
  onViewChange
}: {
  options?: SortOption[];
  value?: string;
  onChange?: (key: string) => void;
  view?: "grid" | "list";
  onViewChange?: (view: "grid" | "list") => void;
}) {
  const lang = useActiveLanguage();
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  return (
    <div ref={ref} className="no-print relative">
      <button type="button" className={triggerClass} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        <ArrowUpDown className="h-3.5 w-3.5" />
        {t(lang, "ds.sort", "Sort")}
      </button>
      {open && (
        <div role="menu" className={panelClass}>
          {options?.map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="menuitemradio"
              aria-checked={value === opt.key}
              className={cn(itemClass, value === opt.key && "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300")}
              onClick={() => {
                onChange?.(opt.key);
                setOpen(false);
              }}
            >
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center">{value === opt.key ? <Check className="h-3.5 w-3.5" /> : null}</span>
              {opt.label}
            </button>
          ))}
          {onViewChange && (
            <div className={cn("flex gap-1 px-2 py-1.5", options?.length ? "mt-1 border-t border-slate-100 dark:border-slate-800" : "")}>
              {(["grid", "list"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    onViewChange(mode);
                    setOpen(false);
                  }}
                  className={cn(
                    "inline-flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold",
                    view === mode
                      ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  )}
                >
                  {mode === "grid" ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
                  {mode === "grid" ? t(lang, "ds.grid_view", "Grid") : t(lang, "ds.list_view", "List")}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
