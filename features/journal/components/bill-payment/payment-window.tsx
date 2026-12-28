"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** The place under the bill's payments where New and Edit open (owner, 28-Dec-2026); without it they open as a window of their own. */
export const PAYMENT_SLOT = "payment-entry-slot";

/** The window used by New / Edit / View payment entry. The header and the buttons stay in place, only the middle scrolls. */
export function PaymentWindow({ title, subtitle, closeLabel, onClose, busy, dir, narrow, children, footer }: {
  title: string; subtitle?: string; closeLabel: string; onClose: () => void; busy?: boolean; dir?: "rtl" | "ltr"; narrow?: boolean; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const id = useId();
  const [slot] = useState(() => (narrow || typeof document === "undefined" ? null : document.getElementById(PAYMENT_SLOT)));
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (slot) box.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }); }, [slot]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", key);
    if (slot) return () => window.removeEventListener("keydown", key);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = before; };
  }, [busy, onClose, slot]);
  if (typeof document === "undefined") return null;
  if (slot) return createPortal(
    <section ref={box} dir={dir} role="dialog" aria-labelledby={id} data-testid="payment-entry-inline" className="scroll-mt-2 border-t-4 border-blue-600 bg-[#f4f8fd] text-slate-900">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 pt-4 sm:px-6"><h2 id={id} className="text-xl font-extrabold text-[#12325e]">{title}</h2>{subtitle && <p className="flex-1 text-sm font-semibold text-slate-600">{subtitle}</p>}<button type="button" disabled={busy} onClick={onClose} aria-label={closeLabel} className="ms-auto grid h-10 w-10 place-items-center self-center rounded-lg hover:bg-slate-200 disabled:opacity-50"><X className="h-5 w-5" /></button></header>
      <div className="p-4 sm:px-6">{children}</div>
      {footer && <footer className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-slate-300 bg-[#f4f8fd] px-4 py-3 sm:px-6">{footer}</footer>}
    </section>, slot);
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
