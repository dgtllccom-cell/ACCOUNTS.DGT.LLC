"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, FileText, MoreVertical, Pencil, Receipt } from "lucide-react";

type Labels = {
  more: string;
  view: string;
  edit: string;
  report: string;
  bill: string;
};

/**
 * Three-dot (⋮) menu used on every card of the Live Customer Order Report.
 * Replaces the separate Edit / View More buttons with one compact menu:
 * View · Edit · Report (A4) · Bill.
 */
export function LiveReportCardMenu({
  labels,
  onView,
  onEdit,
  onReport,
  onBill,
}: {
  labels: Labels;
  onView?: () => void;
  onEdit?: () => void;
  onReport?: () => void;
  onBill?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const items = [
    { key: "view", label: labels.view, icon: Eye, run: onView },
    { key: "edit", label: labels.edit, icon: Pencil, run: onEdit },
    { key: "report", label: labels.report, icon: FileText, run: onReport },
    { key: "bill", label: labels.bill, icon: Receipt, run: onBill },
  ].filter((i) => typeof i.run === "function");

  return (
    <div ref={ref} className="relative shrink-0 print:hidden">
      <button
        type="button"
        aria-label={labels.more}
        title={labels.more}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 top-8 z-40 min-w-[160px] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {items.map(({ key, label, icon: Icon, run }) => (
            <button
              key={key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                run?.();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Icon className="h-3.5 w-3.5 text-slate-500" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
