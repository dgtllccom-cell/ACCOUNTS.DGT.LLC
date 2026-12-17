"use client";

import React, { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { BookOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** The window used by New / Edit / View payment entry. The header and the buttons stay in place, only the middle scrolls. */
export function PaymentWindow({ title, subtitle, closeLabel, onClose, busy, dir, narrow, children, footer }: {
  title: string; subtitle?: string; closeLabel: string; onClose: () => void; busy?: boolean; dir?: "rtl" | "ltr"; narrow?: boolean; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const id = useId();
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", key);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = before; };
  }, [busy, onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div dir={dir} className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/70 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={id} className={cn("flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[96vh] sm:rounded-2xl dark:bg-slate-900", narrow ? "max-w-xl" : "max-w-[1240px]")}>
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-700">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-700 text-white"><BookOpen className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1"><h2 id={id} className="text-lg font-extrabold text-slate-900 dark:text-white">{title}</h2>{subtitle && <p className="text-[13px] text-slate-600 dark:text-slate-400">{subtitle}</p>}</div>
          <button type="button" disabled={busy} onClick={onClose} aria-label={closeLabel} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-900 hover:bg-slate-100 disabled:opacity-50 dark:text-white dark:hover:bg-slate-800"><X className="h-6 w-6" /></button>
        </header>
        {/* not a <div>: globals.css stretches the direct div of every dialog to the full phone width */}
        <section className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">{children}</section>
        {footer && <footer className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-700">{footer}</footer>}
      </div>
    </div>, document.body);
}
