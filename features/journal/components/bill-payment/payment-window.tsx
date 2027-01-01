"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** The window used by New / Edit / View payment entry. The header and the buttons stay in place, only the middle scrolls. */
export function PaymentWindow({ title, subtitle, closeLabel, onClose, busy, dir, narrow, form, children, footer }: {
  title: string; subtitle?: string; closeLabel: string; onClose: () => void; busy?: boolean; dir?: "rtl" | "ltr"; narrow?: boolean; /** the payment form: its own sizes and colours, see payment-form.css */ form?: boolean; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // the keyboard moves into this window, so Escape closes it and not the bill behind it
  useEffect(() => { box.current?.focus(); }, []);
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
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} data-testid="payment-entry-window" className={cn("flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl outline-none sm:h-auto sm:max-h-[96vh] sm:rounded-[10px]", form ? "pf" : "dark:bg-slate-900", narrow ? "max-w-xl" : "max-w-[960px]")}>
        <header className="flex items-center justify-between gap-3 bg-[#12305c] py-[4px] pe-[6px] ps-[14px] text-white">
          <h2 id={id} className="min-w-0 text-[13px] font-semibold leading-[19px]">{title}{subtitle && <> · <bdi>{subtitle}</bdi></>}</h2>
          <button type="button" disabled={busy} onClick={onClose} aria-label={closeLabel} className="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-md hover:bg-white/15 disabled:opacity-50 sm:h-[32px] sm:w-[34px]"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12" /></svg></button>
        </header>
        {/* not a <div>: globals.css stretches the direct div of every dialog to the full phone width */}
        <section className={cn("min-h-0 flex-1 overflow-y-auto", !form && "p-3")}>{children}</section>
        {footer && <footer className={form ? "ft" : "flex flex-wrap items-center gap-2 border-t border-slate-200 bg-[#eef2f9] px-3 py-2 dark:border-slate-700 dark:bg-slate-800"}>{footer}</footer>}
      </div>
    </div>, document.body);
}
