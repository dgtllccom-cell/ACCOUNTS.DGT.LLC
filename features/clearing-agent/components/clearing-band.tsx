"use client";

import { useState, type ReactNode, type TdHTMLAttributes } from "react";
import { ArrowLeft, Copy, Mail, MoreVertical, Printer, RefreshCw, Send } from "lucide-react";
import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { ViewModeToggle } from "@/components/layout/view-mode-toggle";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n/ui";

/** A table cell whose content stays one value when the rows are shown as cards. */
export const Cell = ({ children, ...cell }: TdHTMLAttributes<HTMLTableCellElement>) => <td {...cell}><div className="min-w-0">{children}</div></td>;

/**
 * The one blue bar of a Shipping & Clearing page. `data-page-chrome` makes the ERP's white strip step aside, so its work is done here:
 * one Back button (no second Close), cards / table, and the page's actions behind one button.
 */
export function ClearingBand({ lang, title, icon, search, onSearch, searchPlaceholder, onRefresh, printId, menu, below, children }: { lang: string; title: string; icon: ReactNode; search: string; onSearch: (v: string) => void; searchPlaceholder: string; onRefresh: () => void; /** id of the table to print */ printId: string; /** the page's own lines at the top of the menu */ menu?: Array<{ label: string; icon: ReactNode; onSelect: () => void }>; below?: ReactNode; children?: ReactNode }) {
  const nav = useErpPageNav(), [open, setOpen] = useState(false);
  const print = async () => {
    const { printDomFragmentViaModal } = await import("@/lib/reports/print-dom-fragment");
    if (!printDomFragmentViaModal(printId, title, { lang: lang as never })) window.print();
  };
  const here = () => window.location.href;
  const lines: Array<{ label: string; icon: ReactNode; onSelect: () => void }> = [
    ...(menu ?? []),
    { label: t(lang as never, "com.print_list", "Print / PDF this list"), icon: <Printer />, onSelect: () => void print() },
    { label: t(lang as never, "common.refresh", "Refresh"), icon: <RefreshCw />, onSelect: onRefresh },
    { label: t(lang as never, "pa.whatsapp_share", "WhatsApp Share"), icon: <Send />, onSelect: () => window.open(`https://wa.me/?text=${encodeURIComponent(`${title}\n${here()}`)}`, "_blank", "noopener,noreferrer") },
    { label: t(lang as never, "pa.email", "Email"), icon: <Mail />, onSelect: () => window.open(`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(here())}`, "_self") },
    { label: t(lang as never, "pa.copy_link", "Copy Link"), icon: <Copy />, onSelect: () => void navigator.clipboard?.writeText(here()) }
  ];
  return (
    <div data-page-chrome data-testid="clearing-band">
      <DemoTopBar title={title} icon={icon} search={search} onSearch={onSearch} searchPlaceholder={searchPlaceholder} below={below}
        start={<button type="button" data-testid="band-back" onClick={nav.back} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] bg-white px-3 text-xs font-bold text-indigo-900 hover:bg-blue-50"><ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />{t(lang as never, "pa.back", "Back")}</button>}>
        {children}
        <ViewModeToggle className="[&_[aria-pressed=true]]:!bg-indigo-950" />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild><button type="button" data-testid="band-actions" className={demoGhostBtn}><MoreVertical className="h-3.5 w-3.5" />{t(lang as never, "pa.actions", "Actions")}</button></PopoverTrigger>
          <PopoverContent align="end" className="w-60 p-1.5 text-xs text-slate-900 dark:text-white">{lines.map((x) => <button key={x.label} type="button" onClick={() => { setOpen(false); x.onSelect(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-slate-500">{x.icon}{x.label}</button>)}</PopoverContent>
        </Popover>
      </DemoTopBar>
    </div>
  );
}
