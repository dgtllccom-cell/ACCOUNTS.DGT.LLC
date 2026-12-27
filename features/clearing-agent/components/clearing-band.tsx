"use client";

import type { ReactNode, TdHTMLAttributes } from "react";
import { Printer, RefreshCw } from "lucide-react";
import { DemoTopBar } from "@/components/design/demo-kit";
import { useErpPageMenu, type ErpPageMenuItem } from "@/components/layout/erp-page-menu";
import { t } from "@/lib/i18n/ui";

/** A table cell whose content stays one value when the rows are shown as cards. */
export const Cell = ({ children, ...cell }: TdHTMLAttributes<HTMLTableCellElement>) => <td {...cell}><div className="min-w-0">{children}</div></td>;

/** The blue bar of a register page. The ERP puts its Back, view switch and Actions in it; the page's own lines come first in Actions. */
export function ClearingBand({ lang, title, icon, search, onSearch, searchPlaceholder, onRefresh, printId, menu, below, children }: { lang: string; title: string; icon: ReactNode; search: string; onSearch: (v: string) => void; searchPlaceholder: string; onRefresh: () => void; /** id of the table to print */ printId: string; menu?: ErpPageMenuItem[]; below?: ReactNode; children?: ReactNode }) {
  const print = async () => {
    const { printDomFragmentViaModal } = await import("@/lib/reports/print-dom-fragment");
    if (!printDomFragmentViaModal(printId, title, { lang: lang as never })) window.print();
  };
  useErpPageMenu([
    ...(menu ?? []),
    { key: "print-list", label: t(lang as never, "com.print_list", "Print / PDF this list"), icon: <Printer className="h-4 w-4" />, onSelect: () => void print() },
    { key: "refresh-list", label: t(lang as never, "common.refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" />, onSelect: onRefresh }
  ], { hideDefaults: ["print", "pdf", "edit", "refresh"] });
  return <DemoTopBar title={title} icon={icon} search={search} onSearch={onSearch} searchPlaceholder={searchPlaceholder} below={below} testId="clearing-band">{children}</DemoTopBar>;
}
