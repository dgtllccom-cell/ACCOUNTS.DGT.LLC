"use client";

import { useState, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n/ui";

export type OrderMenuItem = { label: string; icon: ReactNode; onSelect: () => void; red?: boolean; disabled?: boolean };
/** The three dots of a line. */
export function OrderMenu({ lang, items }: { lang: string; items: OrderMenuItem[] }) {
  const [open, setOpen] = useState(false);
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" data-testid="order-menu" aria-label={t(lang as never, "com.more" as never, "More")} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-60 p-1.5 text-xs text-slate-900 dark:text-white">{items.map((x) => <button key={x.label} type="button" disabled={x.disabled} onClick={() => { setOpen(false); x.onSelect(); }} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4 ${x.red ? "text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950" : "hover:bg-slate-100 dark:hover:bg-slate-800 [&_svg]:text-slate-500"}`}>{x.icon}{x.label}</button>)}</PopoverContent></Popover>;
}
