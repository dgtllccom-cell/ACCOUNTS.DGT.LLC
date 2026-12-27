"use client";

import type { ReactNode } from "react";
import { CustomerOrderOfficeFields, type Office, type OfficeChoice, type OfficeLists } from "@/features/clearing-agent/components/customer-order-office-fields";
import { t } from "@/lib/i18n/ui";

/** Customs work at one end of the route: needed or not, and whose office does it. Same choice as on a transit country. */
export function CustomerOrderCustomsRow({ lang, title, required, office, routeCountryId, lists, onRequired, onOffice, testId, save, customsForm, children }: {
  lang: string; title: string; required: boolean; office: Office; routeCountryId: string; lists: OfficeLists; onRequired: (on: boolean) => void; onOffice: (next: OfficeChoice) => void; testId: string; children?: ReactNode; customsForm?: ReactNode; save?: { saved: boolean; busy: boolean; onSave: () => void };
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const seg = (on: boolean, tone: string) => `flex-1 inline-flex items-center justify-center rounded-lg px-2 py-1.5 text-xs font-bold ${on ? `${tone} text-white` : "text-slate-600 dark:text-slate-300"}`;
  return (
    <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800" data-testid={testId}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{title}</span>
        <div className="flex w-32 rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button type="button" aria-pressed={required} onClick={() => onRequired(true)} className={seg(required, "bg-blue-600")}>{tt("yes", "Yes")}</button>
          <button type="button" aria-pressed={!required} onClick={() => onRequired(false)} className={seg(!required, "bg-slate-700")}>{tt("no", "No")}</button>
        </div>
      </div>
      {required && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><CustomerOrderOfficeFields lang={lang} office={office} routeCountryId={routeCountryId} lists={lists} onChange={onOffice} save={save} customsForm={customsForm}>{children}</CustomerOrderOfficeFields></div>}
    </div>
  );
}
