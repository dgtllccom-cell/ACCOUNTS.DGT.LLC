"use client";

import type { ReactNode } from "react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

/**
 * A4 print header (title, branch / scope line, date). Invisible on screen, shown only when printing,
 * so Print / PDF come out as a clean report in the same design. Display only: no data is changed.
 */
export function PrintHeader({ title, scope }: { title: ReactNode; scope?: ReactNode }) {
  const lang = useActiveLanguage();
  return (
    <div className="erp-print-header hidden print:block" aria-hidden="true">
      <div className="flex items-end justify-between gap-4 border-b-2 border-blue-700 pb-2">
        <div>
          <div className="text-[10pt] font-black tracking-wide text-slate-500">DGT LLC · ERP</div>
          <div className="text-[15pt] font-black text-slate-900">{title}</div>
          {scope ? <div className="text-[9pt] font-semibold text-slate-600">{scope}</div> : null}
        </div>
        <div className="text-end text-[9pt] font-semibold text-slate-600" suppressHydrationWarning>
          {t(lang, "ds.printed_on", "Printed on")}:{" "}
          {new Date().toLocaleDateString(`${lang}-u-ca-gregory-nu-latn`, { day: "2-digit", month: "short", year: "numeric" })}
        </div>
      </div>
    </div>
  );
}
