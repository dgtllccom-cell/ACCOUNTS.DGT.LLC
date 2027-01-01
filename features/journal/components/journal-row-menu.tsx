"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Eye, FileText, MoreVertical, Pencil, Printer } from "lucide-react";
import { t } from "@/lib/i18n/ui";

/** The ⋮ menu at the end of a payment register row: Journal (payment), full bill view, invoice templates, edit. */
export function JournalRowMenu({ lang, onJournal, onView, onFullBill, onInvoice, onEdit, onPrint }: { lang: string; onJournal?: () => void; onPrint?: () => void; onView: () => void; onFullBill?: () => void; onInvoice?: () => void; onEdit?: () => void }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const L = (key: string, fallback: string) => t(lang as never, key as never, fallback);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    document.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("click", close); window.removeEventListener("scroll", close, true); };
  }, [pos]);

  const items = [
    { key: "journal", label: L("pjm.journal", "Journal / Payment"), Icon: BookOpen, run: onJournal },
    { key: "view", label: L("common.view_details", "View Details"), Icon: Eye, run: onView },
    { key: "full-bill", label: L("btr.full_bill", "Full bill with payments"), Icon: Printer, run: onFullBill },
    { key: "invoice", label: L("pjm.invoice", "Print / Invoice Template"), Icon: FileText, run: onInvoice },
    { key: "print", label: L("common.print", "Print"), Icon: Printer, run: onPrint },
    { key: "edit", label: L("pjm.edit", "Edit Bill"), Icon: Pencil, run: onEdit },
  ];

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={L("pjm.journal", "Journal / Payment")}
        aria-expanded={Boolean(pos)}
        data-testid="journal-row-menu"
        onClick={(event) => {
          event.stopPropagation();
          const rect = button.current!.getBoundingClientRect();
          setPos(pos ? null : { top: Math.min(rect.bottom + 4, window.innerHeight - 215), left: Math.max(8, Math.min(rect.right - 224, window.innerWidth - 232)) });
        }}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563eb] !p-0 text-white shadow-sm transition hover:bg-[#1d4ed8]"
      >
        <MoreVertical className="h-4 w-4 shrink-0" />
      </button>
      {pos && createPortal(
        <div role="menu" style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 10000 }} className="w-56 rounded-xl border border-slate-200 bg-white p-1 text-start shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          {items.filter((item) => item.run).map(({ key, label, Icon, run }) => (
            <button key={key} type="button" role="menuitem" data-testid={`journal-menu-${key}`} onClick={() => { setPos(null); run!(); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800">
              <Icon className="h-4 w-4 text-blue-600" />
              {label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
