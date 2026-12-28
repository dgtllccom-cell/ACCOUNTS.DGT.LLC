"use client";

/**
 * Shared chrome for the HR pages owned by developer D (HR Country Rules, Employee KYC & Documents, Gratuity, Share Forms):
 * ONE thin top bar (the ERP's Back / ⋮ / ✕ join it through page-band) → title → role + country dropdown → search,
 * the ⋮ menu carries Print / PDF / Export, 3 compact page cards, full-grid tables. Display only.
 */
import React from "react";
import { Download, FileText, Printer } from "lucide-react";
import { DemoCard, DemoCards, DemoTopBar, DEMO_CARD_COLORS, demoInput } from "@/components/design/demo-kit";
import { ScopeFilter, useScopeFilter } from "@/components/layout/top-bar-tools";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { openUniversalPrintReport, type UniversalPrintInput } from "@/lib/reports/universal-print-engine";
import type { ErpScope } from "@/lib/hooks/use-erp-scope";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

export { rgTh, rgTd, rgNum } from "@/components/design/register-cells";

/** Thin-grid table: every cell bordered (owner: "lining" on rows and columns). */
export const hrTable = "w-full border-collapse text-xs";

/** CSV with a UTF-8 BOM so Urdu / Arabic headers open correctly in Excel. */
export function downloadCsv(fileName: string, header: string[], lines: Array<Array<unknown>>) {
  const csv = [header, ...lines].map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Print / PDF / Export go into the page's ONE ⋮ menu (the ERP top bar owns it). */
export function useHrPrintMenu(lang: string, opts: { config: () => UniversalPrintInput; onExport?: () => void; extra?: Array<{ key: string; label: string; onSelect: () => void; icon?: React.ReactNode }> }) {
  const open = (autoPrint: boolean) => {
    const c = opts.config();
    openUniversalPrintReport({ ...c, lang, autoPrint });
  };
  useErpPageMenu([
    { key: "hrd-print", label: t(lang, "hrd.menu_print", "Print"), icon: <Printer className="h-4 w-4" aria-hidden />, onSelect: () => open(true) },
    { key: "hrd-pdf", label: t(lang, "hrd.menu_pdf", "PDF preview"), icon: <FileText className="h-4 w-4" aria-hidden />, onSelect: () => open(false) },
    ...(opts.extra ?? []),
    ...(opts.onExport ? [{ key: "hrd-export", label: t(lang, "hrd.menu_export", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: opts.onExport }] : []),
  ], { hideDefaults: ["print", "pdf", "edit"] });
}

/** The page's thin top bar: title · role + country dropdown · search · (children = page buttons). */
export function HrTopBar<T>({
  title, icon, lang, rows, getCountry, getBranch, scopeOverride, search, onSearch, searchPlaceholder, children, onScopeRows, testId,
}: {
  title: React.ReactNode;
  icon: React.ReactNode;
  lang: string;
  rows: T[];
  getCountry: (r: T) => string | null | undefined;
  getBranch: (r: T) => string | null | undefined;
  /** For static previews only (the live page reads the session). */
  scopeOverride?: ErpScope;
  search: string;
  onSearch: (v: string) => void;
  searchPlaceholder: string;
  children?: React.ReactNode;
  onScopeRows: (rows: T[]) => void;
  testId?: string;
}) {
  const sf = useScopeFilter(rows, getCountry, getBranch);
  const filtered = sf.filtered;
  React.useEffect(() => { onScopeRows(filtered); }, [filtered, onScopeRows]);
  const scope = scopeOverride ?? sf.scope;
  return (
    <DemoTopBar title={title} icon={icon} testId={testId} level={scope.isSuperAdmin || scope.mode === "super_admin" ? "super" : scope.mode === "country" ? "country" : scope.loading ? "super" : "branch"}>
      <ScopeFilter scope={scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
      <label className="relative block w-full sm:w-60">
        <span className="sr-only">{searchPlaceholder}</span>
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden />
        <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder} data-testid={testId ? `${testId}-search` : undefined} className={cn(demoInput, "w-full ps-8")} />
      </label>
      {children}
      {/* lang is read so the bar re-renders with the language */}
      <span hidden data-lang={lang} />
    </DemoTopBar>
  );
}

/** Three compact cards with the page's own figures. */
export function HrCards({ cards }: { cards: Array<{ title: React.ReactNode; sub?: React.ReactNode; icon: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; testId?: string; onClick?: () => void; active?: boolean }> }) {
  return (
    <DemoCards>
      {cards.map((c, i) => (
        <DemoCard key={i} title={c.title} sub={c.sub} icon={c.icon} color={DEMO_CARD_COLORS[i % DEMO_CARD_COLORS.length]} testId={c.testId} onClick={c.onClick}
          className={c.active ? "ring-2 ring-offset-1 ring-blue-300" : undefined}>
          <b className="block font-mono text-[clamp(18px,1.9vw,26px)] font-extrabold leading-tight tabular-nums text-slate-900 dark:text-slate-100">{typeof c.value === "string" || typeof c.value === "number" ? <bdi dir="ltr">{c.value}</bdi> : c.value}</b>
          {c.note ? <small className="mt-0.5 block break-words text-[11px] font-semibold text-slate-500">{c.note}</small> : null}
        </DemoCard>
      ))}
    </DemoCards>
  );
}

/** Small status chip. */
export function HrChip({ tone, children, testId }: { tone: "green" | "amber" | "red" | "slate" | "blue"; children: React.ReactNode; testId?: string }) {
  const cls = {
    green: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    red: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
    slate: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    blue: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300",
  }[tone];
  return <span data-testid={testId} className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold", cls)}>{children}</span>;
}
