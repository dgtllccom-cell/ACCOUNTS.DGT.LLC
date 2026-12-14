"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

export type RowAction = { key: string; label: string; icon: ReactNode; onSelect: () => void };

/** The three-dot menu of a table row. Positioned on the window so a scrolling table cannot cut it off. */
export function RowActionMenu({ label, actions, dir = "ltr" }: { label: string; actions: RowAction[]; dir?: "ltr" | "rtl" }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [at]);

  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current!.getBoundingClientRect();
    const width = 168;
    const height = actions.length * 34 + 10;
    const top = box.bottom + height > window.innerHeight ? Math.max(8, box.top - height) : box.bottom + 4;
    const left = Math.min(Math.max(8, dir === "rtl" ? box.left : box.right - width), window.innerWidth - width - 8);
    setAt({ top, left });
  };

  return (
    <span className="inline-block" onClick={(e) => e.stopPropagation()}>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(at)}
        className="inline-flex h-6 w-8 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
      {at ? (
        <div role="menu" dir={dir} style={at} className="fixed z-[150] w-[168px] rounded-xl border border-slate-200 bg-white py-1 text-start shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {actions.map((a) => (
            <button
              key={a.key}
              type="button"
              role="menuitem"
              onClick={() => { setAt(null); a.onSelect(); }}
              className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
