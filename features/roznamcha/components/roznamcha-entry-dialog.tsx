"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Calculator, X } from "lucide-react";

/** Shared entry shell. The caller owns all validation and posting. */
export function RoznamchaEntryDialog({ title, description, closeLabel, onClose, children, busy }: {
  title: string;
  description: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-3 sm:p-5 md:p-6 overflow-y-auto animate-in fade-in duration-200"
      onClick={busy ? undefined : onClose}>
      <div id="new-roznamcha-entry-card" role="dialog" aria-modal="true" aria-labelledby="roznamcha-entry-title"
        className="relative w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-slate-100 p-4 sm:p-5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.65)] dark:border-slate-800 dark:bg-slate-950 transition-all my-auto"
        onClick={event => event.stopPropagation()}>
        <div className="-mx-4 -mt-4 sm:-mx-5 sm:-mt-5 flex items-center justify-between gap-3 rounded-t-2xl bg-gradient-to-r from-blue-900 to-slate-900 px-4 py-3 sm:px-5 text-white">
          <div className="flex items-center gap-3.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-700 text-white shadow-[0_6px_14px_-4px_rgba(4,120,87,0.7),inset_0_1px_0_rgba(255,255,255,0.4)] shrink-0">
              <Calculator className="h-4 w-4 stroke-[2.2]" />
            </div>
            <div>
              <h2 id="roznamcha-entry-title" className="text-base font-black text-white tracking-tight">{title}</h2>
              <p className="text-[11px] font-medium text-slate-300">{description}</p>
            </div>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label={closeLabel} title={closeLabel}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0 disabled:opacity-50">
            <X className="h-5 w-5 stroke-[2.5]" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
