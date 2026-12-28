"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { DemoListBar, DemoTablePanel } from "@/components/design/demo-kit";
import { Cell } from "@/features/clearing-agent/components/clearing-band";
import { billLevelOf, type BillLevel } from "@/lib/clearing/bill-roles";
import { t } from "@/lib/i18n/ui";

/** How far the work of a line is: nothing done yet, being worked on, finished. */
export type WorkTone = "red" | "yellow" | "done";
const ORDER: Record<WorkTone, number> = { red: 0, yellow: 1, done: 2 };
const EDGE: Record<WorkTone, string> = {
  red: "bg-rose-50 hover:bg-rose-100 dark:bg-[#2a1520] dark:hover:bg-[#361a28] [&>td:first-child]:shadow-[inset_4px_0_0_#e11d48] rtl:[&>td:first-child]:shadow-[inset_-4px_0_0_#e11d48]",
  yellow: "bg-amber-50 hover:bg-amber-100 dark:bg-[#272011] dark:hover:bg-[#332a16] [&>td:first-child]:shadow-[inset_4px_0_0_#f59e0b] rtl:[&>td:first-child]:shadow-[inset_-4px_0_0_#f59e0b]",
  done: "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800"
};
export const soft = "block text-[10.5px] text-slate-600 dark:text-slate-400";
export const mono = "font-mono text-[11px]";

/** Words with more behind them: the mouse, the keyboard or a touch shows it. */
export function Tip({ children, rows, title, className = "" }: { children: ReactNode; title?: ReactNode; rows: Array<[string, ReactNode]>; className?: string }) {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null), ref = useRef<HTMLButtonElement>(null), id = useId(), full = rows.filter(([, v]) => v !== "" && v != null && v !== false);
  useEffect(() => { if (!at) return; const off = () => setAt(null); window.addEventListener("scroll", off, true); return () => window.removeEventListener("scroll", off, true); }, [at]);
  // on a phone the touch itself is also told as mouse and focus: only the press opens it there, or it would close again at once
  const touch = () => typeof matchMedia === "function" && matchMedia("(hover: none)").matches;
  if (!full.length) return <span className={className}>{children}</span>;
  const show = () => { const r = ref.current!.getBoundingClientRect(), up = r.bottom + 60 + full.length * 24 > window.innerHeight; setAt({ x: Math.max(8, Math.min(r.left, window.innerWidth - 328)), y: up ? r.top - 6 : r.bottom + 6, up }); };
  return <>
    <button ref={ref} type="button" data-print-text data-testid="tip" aria-describedby={at ? id : undefined} onMouseEnter={() => { if (!touch()) show(); }} onMouseLeave={() => setAt(null)} onFocus={() => { if (!touch()) show(); }} onBlur={() => setAt(null)} onClick={(e) => { if (touch()) { e.stopPropagation(); if (at) setAt(null); else show(); } }}
      className={`text-start underline decoration-slate-400 decoration-dotted underline-offset-4 ${className}`}>{children}</button>
    {at && createPortal(<div id={id} role="tooltip" className="pointer-events-none fixed z-[10040] w-80 max-w-[calc(100vw-16px)] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-white" style={{ left: at.x, top: at.y, transform: at.up ? "translateY(-100%)" : undefined }}>
      {title && <p className="m-0 mb-2 border-b border-slate-200 pb-2 text-[13px] font-bold dark:border-slate-700">{title}</p>}
      <dl className="m-0 space-y-1.5">{full.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold">{v}</dd></div>)}</dl></div>, document.body)}
  </>;
}

/** Every login starts with its own report and may go down, never up. */
export function useLevel(who: Parameters<typeof billLevelOf>[0]) {
  const mine = billLevelOf(who), levels: BillLevel[] = mine === "super" ? ["super", "country", "branch"] : mine === "country" ? ["country", "branch"] : ["branch"], [chosen, setLevel] = useState<BillLevel | null>(null);
  return { levels, level: chosen && levels.includes(chosen) ? chosen : mine, setLevel };
}
export function LevelTabs({ lang, levels, level, onLevel }: { lang: string; levels: BillLevel[]; level: BillLevel; onLevel: (l: BillLevel) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f);
  if (levels.length < 2) return null;
  return <div role="tablist" aria-label={tt("lv_view", "Report")} className="flex gap-0.5 rounded-[10px] bg-white/15 p-0.5">{levels.map((l) => <button key={l} type="button" role="tab" data-testid={`level-${l}`} aria-selected={level === l} onClick={() => onLevel(l)} className={`h-7 whitespace-nowrap rounded-lg px-3 text-xs font-bold ${level === l ? "bg-white text-indigo-950" : "text-white hover:bg-white/15"}`}>{{ super: tt("card_super", "Super Admin"), country: tt("card_country", "Country Admin"), branch: tt("jr_branch_admin", "Branch Admin") }[l]}</button>)}</div>;
}

const DOTS: Record<WorkTone, string> = { red: "bg-rose-500", yellow: "bg-amber-400", done: "bg-emerald-500" };
/** What the three colours mean. */
export const Legend = ({ words }: { words: Record<WorkTone, string> }) => <span className="flex items-center gap-3 ps-2 text-[11px] font-semibold">{(["red", "yellow", "done"] as const).map((x) => <span key={x} className="flex items-center gap-1.5 whitespace-nowrap"><i className={`h-2 w-2 rounded-full ${DOTS[x]}`} />{words[x]}</span>)}</span>;
export type Head = { group: string; label: string; sub?: string; end?: boolean; width?: number };
/**
 * The register table of the Shipping & Clearing pages, in the look of the Purchase Booking register: blue bar, a line of group titles,
 * ruled cells, and the state of the work on the edge of the line. Not started is red and first, running is yellow, finished is plain and goes to the bottom.
 */
export function JournalTable<T>({ lang, id, title, heads, rows, keyOf, cells, tone, place, level, bar, onOpen, menu, foot, words: own, noBar, under, testId = "journal-row", empty }: {
  lang: string; id: string; title: string; heads: Head[]; rows: T[]; keyOf: (r: T) => string; cells: (r: T, no: number) => ReactNode[]; tone: (r: T) => WorkTone;
  /** country and branch of a line: the Super Admin's table is grouped by both, a country's by its branches */ place: (r: T) => { country: string; branch: string };
  level: BillLevel; bar?: ReactNode; onOpen: (r: T) => void; menu?: (r: T) => ReactNode; foot?: ReactNode; /** what the three colours mean here, when it is not work */ words?: Record<WorkTone, string>; testId?: string; /** the page's own bar already carries the name and the views: no second bar */ noBar?: boolean;
  /** said inside the table when it has no line yet */ empty?: string;
  /** lines that belong together under one heading of their own (the bills of an order); they keep their order, are short, and can be folded */ under?: { key: (r: T) => string; head: (rows: T[]) => ReactNode; menu?: (rows: T[]) => ReactNode };
}) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), counts = (l: T[]) => (["red", "yellow", "done"] as const).map((x) => l.filter((r) => tone(r) === x).length);
  const words: Record<WorkTone, string> = own ?? { red: tt("tone_red", "Not started"), yellow: tt("tone_yellow", "Work running"), done: tt("tone_done", "Complete") }, dot = DOTS;
  const bands = heads.reduce<Array<{ name: string; n: number }>>((l, h) => { const last = l.at(-1); if (last?.name === h.group) last.n++; else l.push({ name: h.group, n: 1 }); return l; }, []);
  const [shut, setShut] = useState<string[]>([]), sorted = under ? rows : [...rows].sort((a, b) => ORDER[tone(a)] - ORDER[tone(b)]), by = (l: T[], of: (r: T) => string) => [...l.reduce((m, r) => m.set(of(r), [...(m.get(of(r)) ?? []), r]), new Map<string, T[]>())];
  const span = heads.length + 1 + (menu ? 1 : 0), th = "border border-slate-200 px-[5px] py-1.5 align-bottom font-bold dark:border-slate-700", td = "border border-slate-200 px-[5px] py-1 align-top dark:border-slate-700";
  let no = 0;
  const line = (r: T) => { no++; return (
    <tr key={keyOf(r)} data-testid={testId} data-tone={tone(r)} onClick={() => onOpen(r)} className={`cursor-pointer transition-colors ${EDGE[tone(r)]}`}>
      <Cell className={`${td} w-10 text-center font-bold text-slate-600 dark:text-slate-300`}>{no}</Cell>
      {cells(r, no).map((c, i) => <Cell key={i} className={`${td} ${heads[i].end ? "text-end tabular-nums" : ""}`} style={heads[i].width ? { minWidth: heads[i].width } : undefined}>{c}</Cell>)}
      {menu && <Cell className={`${td} sticky end-0 w-9 bg-inherit !px-1 text-center`} data-print-exclude onClick={(e) => e.stopPropagation()}>{menu(r)}</Cell>}
    </tr>); };
  const lines = (l: T[]) => (!under ? l.map(line) : by(l, under.key).map(([k, mine]) => { const off = shut.includes(k), flip = () => setShut(off ? shut.filter((x) => x !== k) : [...shut, k]); no = 0; return <Fragment key={k}>
    <tr data-testid="under-row" onClick={flip} className="cursor-pointer bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"><td colSpan={span - (menu ? 1 : 0)} className="border border-slate-200 px-2 py-2 ps-10 dark:border-slate-700"><span className="flex items-center gap-2"><button type="button" data-print-exclude aria-expanded={!off} aria-label={k} onClick={(e) => { e.stopPropagation(); flip(); }} className="grid h-6 w-6 shrink-0 place-items-center rounded-md hover:bg-white dark:hover:bg-slate-900"><ChevronDown className={`h-4 w-4 transition-transform ${off ? "-rotate-90 rtl:rotate-90" : ""}`} /></button><span className="min-w-0 flex-1">{under.head(mine)}</span></span></td>{menu && <td data-print-exclude className="sticky end-0 border border-slate-200 bg-inherit px-1 text-center dark:border-slate-700" onClick={(e) => e.stopPropagation()}>{under.menu?.(mine)}</td>}</tr>
    {!off && mine.map(line)}</Fragment>; }));
  const groupRow = (key: string, name: ReactNode, l: T[]) => { const [red, yellow, done] = counts(l); return (
    <tr key={key} data-testid="group-row"><td colSpan={span} className="border border-slate-200 bg-indigo-50 px-3 py-1.5 dark:border-slate-700 dark:bg-indigo-950/40">
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><b className="text-[13px] text-indigo-950 dark:text-indigo-100">{name}</b><span className="text-slate-600 dark:text-slate-300">{l.length}</span>{([["red", red], ["yellow", yellow], ["done", done]] as const).filter(([, n]) => n).map(([x, n]) => <span key={x} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200"><i className={`h-2 w-2 rounded-full ${dot[x]}`} />{words[x]}: <b>{n}</b></span>)}</span></td></tr>); };
  return (
    <DemoTablePanel>
      {!noBar && <DemoListBar title={title} count={rows.length}>{bar}<Legend words={words} /></DemoListBar>}
      <div id={id} className="overflow-x-auto"><table data-no-cards className="w-full border-collapse text-[11.25px] leading-[1.35] text-slate-900 dark:text-white" data-testid={`${id}-table`}>
        <thead><tr className="bg-[#16314f] text-white"><th aria-hidden="true" className="border border-[#2b4a6d]" />{bands.map((b, i) => <th key={i} colSpan={b.n} className="border border-[#2b4a6d] px-3 py-1.5 !text-center text-[11px] font-bold uppercase tracking-wide">{b.name}</th>)}{menu && <th aria-hidden="true" data-print-exclude className="border border-[#2b4a6d]" />}</tr>
          <tr className="bg-blue-50 text-indigo-950 dark:bg-slate-800 dark:text-slate-100"><th className={`${th} !text-center`}>#</th>{heads.map((h) => <th key={h.label} className={`${th} ${h.end ? "!text-end" : "!text-start"}`}>{h.label}{h.sub && <small className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-400">{h.sub}</small>}</th>)}{menu && <th data-print-exclude className={th}><span className="sr-only">{tt("more", "More")}</span></th>}</tr></thead>
        <tbody>{!rows.length && empty ? <tr data-testid="empty-row"><td colSpan={span} className="border border-slate-200 bg-white px-3 py-10 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">{empty}</td></tr> : level === "super" ? by(sorted, (r) => place(r).country).map(([c, l]) => <Fragment key={c}>{by(l, (r) => place(r).branch).map(([b, bl]) => <Fragment key={b}>{groupRow(`${c}|${b}`, b === c ? c : <>{b}<span className="ms-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{c}</span></>, bl)}{lines(bl)}</Fragment>)}</Fragment>)
          : level === "country" ? by(sorted, (r) => place(r).branch).map(([b, l]) => <Fragment key={b}>{groupRow(b, b, l)}{lines(l)}</Fragment>) : lines(sorted)}</tbody>
        {foot && <tfoot><tr><td colSpan={span} className="border border-slate-200 bg-blue-50 px-3 py-2.5 font-bold text-indigo-950 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{foot}</td></tr></tfoot>}
      </table></div>
    </DemoTablePanel>
  );
}
