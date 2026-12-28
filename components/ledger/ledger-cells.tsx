"use client";

import type { ReactNode } from "react";
import { narrationParts, shortNarration, shortSerial, transferKind } from "@/lib/reports/narration";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";

/** Two values that belong together, one under the other. */
export function Stacked({ top, below, className, mono }: { top: ReactNode; below?: ReactNode; className?: string; mono?: boolean }) {
  return (
    <span className={cn("block leading-[1.35]", className)}>
      <span className={cn("block font-bold text-slate-900 dark:text-slate-100", mono && "font-mono")}>{top || "—"}</span>
      {below ? <span className={cn("block text-[11px] text-slate-500 dark:text-slate-400", mono && "font-mono")}>{below}</span> : null}
    </span>
  );
}

/** The posting text in two wide lines. The full text opens on hover. */
export function NarrationCell({ text, before }: { text: string | null | undefined; before?: string }) {
  const parts = shortNarration(text);
  if (!parts.length && !before) return <span className="text-slate-400">—</span>;
  return (
    <span dir="auto" className="line-clamp-2 min-w-[340px] 2xl:min-w-[440px] whitespace-normal break-words text-[11.5px] leading-[1.45] text-slate-800 dark:text-slate-200">
      {before ? <><b>{before}</b>{parts.length ? <Dot /> : null}</> : null}
      {parts.map((p, i) => <span key={i}>{i ? <Dot /> : null}{p.label ? <span className="text-slate-500 dark:text-slate-400">{p.label}: </span> : null}<span className={i === 0 && p.label ? "font-bold" : undefined}>{p.value}</span></span>)}
    </span>
  );
}
const Dot = () => <span className="px-1.5 text-slate-300 dark:text-slate-600">·</span>;
/** The text of the hover card: one line for each part. */
export const narrationHover = (text: string | null | undefined) => narrationParts(text).map((p) => (p.label ? `${p.label}: ${p.value}` : p.value)).join("\n");

/** The number and, under it, how it was paid and that number: a narrow cell. The full number and text open on hover. */
export function EntryNoCell({ no, kind }: { no: string | null | undefined; kind: string }) {
  return (
    <span className="block max-w-[104px] leading-[1.3]" dir="ltr">
      <span className="block truncate font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">{shortSerial(no) || "—"}</span>
      {kind ? <span className="block truncate text-[10.5px] text-slate-600 dark:text-slate-400">{kind}</span> : null}
    </span>
  );
}

/** One serial is shown, the country's; all three open on hover. */
export function serialOf(line: { superAdminSerialNo?: string | null; countrySerialNo?: string | null; branchSerialNo?: string | null }) {
  const all = [line.superAdminSerialNo, line.countrySerialNo, line.branchSerialNo].filter(Boolean) as string[];
  return { shown: shortSerial(line.countrySerialNo || line.branchSerialNo || line.superAdminSerialNo) || "—", all: all.join("\n") };
}

const CATEGORY: Record<string, string> = { purchase_booking: "Purchase Booking", local_purchase: "Local Purchase", sales: "Sales", cash: "Cash", bank: "Bank", opening: "Opening" };
/** What was entered, for the line under its number: the way it was paid and that number, else the kind of bill and its number. */
export function entryKind(line: { description?: string | null; category?: string | null; billNo?: string | null }, lang: string): string {
  const { type, no } = transferKind(line.description), kind = line.category && CATEGORY[line.category] ? t(lang as never, `ltab.cat_${line.category}` as never, CATEGORY[line.category]) : "";
  return [type || kind, no || (type ? "" : line.billNo)].filter(Boolean).join(" · ");
}

export const ledgerTh = "px-2.5 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 whitespace-nowrap";
export const ledgerTd = "px-2.5 py-2 align-middle text-xs text-slate-700 dark:text-slate-300";
export const DrCrMark = ({ side }: { side: string }) => side !== "DR" && side !== "CR" ? <span className="text-slate-400">—</span> : (
  <span className={cn("inline-block rounded px-1.5 py-0.5 text-[11px] font-extrabold", side === "DR" ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300")}>{side}</span>
);
