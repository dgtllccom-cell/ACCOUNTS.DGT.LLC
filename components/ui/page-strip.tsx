"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

/**
 * The one thin top strip every restyled page shares: strong Back button, page title (+ optional
 * subtitle), then page controls (search, filters, main button, Actions, Sort) in the right slot.
 * No breadcrumb. Layout only: all behaviour stays in the page that uses it.
 */
export function PageStrip({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  const router = useRouter();
  const lang = useActiveLanguage();
  return (
    <div data-page-chrome className="no-print flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-s-4 border-slate-200 border-s-blue-600 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:border-s-blue-500 dark:bg-slate-950">
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3.5 text-xs font-black text-blue-700 transition hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {t(lang, "common.back", "Back")}
      </button>
      <div className="min-w-0">
        <h1 className="break-words text-base font-black tracking-tight text-slate-900 dark:text-white">{title}</h1>
        {subtitle ? <p className="hidden break-words text-[11px] font-medium text-slate-500 md:block dark:text-slate-400">{subtitle}</p> : null}
      </div>
      {children ? <div className="ms-auto flex flex-wrap items-center gap-1.5">{children}</div> : null}
    </div>
  );
}
