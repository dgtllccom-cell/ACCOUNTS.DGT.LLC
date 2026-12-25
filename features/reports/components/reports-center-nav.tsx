"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ChevronDown, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

/** One button that opens the list of reports: only the ones the login may open (computed on the server from the route policy). */
export function ReportsCenterNav({ lang, items, activeKey }: { lang: string; items: Array<{ key: string; href: string; labelKey: string; fallback: string }>; activeKey: string }) {
  const s = useErpScreen("rc", lang as never);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (items.length <= 1) return null;
  const now = items.find((c) => c.key === activeKey);
  return (
    <nav ref={box} dir={s.dir} aria-label={s.t("nav.aria", "Report categories")} data-testid="reports-center-nav" className="relative">
      <button type="button" data-testid="rc-nav-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex h-10 w-full items-center gap-2 rounded-lg bg-blue-700 px-3 text-[13px] font-bold text-white hover:bg-blue-800">
        <LayoutList className="h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 flex-1 break-words text-start">{now ? s.tGlobal(now.labelKey, now.fallback) : s.t("nav.aria", "Report categories")}</span><ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="absolute start-0 top-full z-40 mt-1 w-full min-w-[270px] overflow-hidden rounded-lg border border-slate-300 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {items.map((c) => (
            <Link key={c.key} href={c.href as Route} data-testid={`rc-nav-${c.key}`} aria-current={c.key === activeKey ? "page" : undefined} onClick={() => setOpen(false)}
              className={cn("flex min-h-10 items-center px-3.5 text-[13px] font-semibold", c.key === activeKey ? "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" : "text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800")}>
              {s.tGlobal(c.labelKey, c.fallback)}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
