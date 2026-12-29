"use client";

import { withPaperFonts } from "@/lib/print-templates/paper-fonts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ListChecks, MoreVertical } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";

/** A document exactly as it prints, on its own sheet; on a small screen the sheet is made smaller. */
export function PaperSheet({ lang, html, mark, testId = "paper" }: { lang: string; /** makes the document */ html: () => Promise<string>; /** changes when the document changes */ mark: string; testId?: string }) {
  const [doc, setDoc] = useState(""), [size, setSize] = useState({ scale: 1, height: 1123 }), box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { let live = true; void html().then((h) => { if (live) setDoc(h); }); return () => { live = false; }; }, [lang, mark]);
  const fit = () => { const d = frame.current?.contentDocument; setSize({ scale: Math.min(1, (box.current?.clientWidth ?? 820) / 820), height: Math.max(600, d?.body?.scrollHeight ?? 1123) }); };
  useEffect(() => { fit(); if (typeof ResizeObserver === "undefined") return; const watch = new ResizeObserver(fit); if (box.current) watch.observe(box.current); return () => watch.disconnect(); }, []);
  return <div ref={box} dir="ltr" data-testid={testId} className="mx-auto w-full max-w-[820px] overflow-hidden bg-white shadow-[0_1px_4px_rgba(15,23,42,0.18)]" style={{ height: size.height * size.scale }}>
    {doc ? <iframe ref={frame} title={t(lang as never, "com.view_bill" as never, "View bill")} srcDoc={withPaperFonts(doc)} sandbox="allow-same-origin" onLoad={fit} className="mx-auto block border-0 bg-white" style={{ width: 820, height: size.height, transform: `scale(${size.scale})`, transformOrigin: "top left", ...(size.scale < 1 ? { marginInline: 0 } : {}) }} /> : <p className="m-0 p-8 text-center text-xs">{t(lang as never, "com.reading" as never, "Reading...")}</p>}
  </div>;
}

let leaving: ReturnType<typeof setTimeout> | undefined, going = false, waiting: Array<() => void> = [];
/** Takes the closed window's own step out of the history. Next does not hear of it: page and address stay the same, and hearing it would throw away a navigation that has just begun. */
function stepBack(mark: string) {
  const at = window.location.href; going = true;
  const done = (e?: PopStateEvent) => {
    window.removeEventListener("popstate", done, true); clearTimeout(late); going = false;
    if (e && window.location.href === at && window.history.state?.over !== mark) e.stopImmediatePropagation();
    const next = waiting; waiting = []; next.forEach((go) => go());
  };
  const late = setTimeout(() => done(), 600);
  window.addEventListener("popstate", done, true); window.history.back();
}
/** Goes to another page once the window that was just closed has left the history, so Back from there comes to this page at once. */
export function afterClosing(go: () => void) { setTimeout(() => { if (leaving || going) waiting.push(go); else go(); }, 0); }
/** The browser's own Back closes a window that lies over the page, instead of leaving the page. A window that takes the place of another keeps its step in the history. */
export function useBackCloses(onClose: () => void) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const mark = `over-${Date.now()}-${Math.random()}`, state = { ...(window.history.state ?? {}), over: mark }; let gone = false;
    if (leaving) { clearTimeout(leaving); leaving = undefined; window.history.replaceState(state, ""); } else window.history.pushState(state, "");
    const back = () => { if (window.history.state?.over !== mark && !gone) { gone = true; close.current(); } };
    window.addEventListener("popstate", back);
    return () => { window.removeEventListener("popstate", back); if (gone || window.history.state?.over !== mark) return; gone = true; leaving = setTimeout(() => { leaving = undefined; if (window.history.state?.over === mark) stepBack(mark); else { const next = waiting; waiting = []; next.forEach((go) => go()); } }, 0); };
  }, []);
}
/** The same for a window that is not a component of its own. */
export function BackCloses({ onClose }: { onClose: () => void }) { useBackCloses(onClose); return null; }

/**
 * Escape closes only what lies on top: an open list or menu first, then the window over the paper, then the paper. It is read before the
 * others hear the key, while everything is still on the screen.
 */
export function useEscapeCloses(onClose: () => void, over = "") {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || printStore.getState().isOpen || document.querySelector(`[data-radix-popper-content-wrapper],[cmdk-root]${over ? `,${over}` : ""}`)) return;
      e.preventDefault(); close.current();
    };
    window.addEventListener("keydown", key, true); return () => window.removeEventListener("keydown", key, true);
  }, [over]);
}
/** The keyboard goes into the window that opened, and back to where it was when the window closes. */
export function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, box = ref.current;
    if (box && !box.contains(before)) box.focus({ preventScroll: true });
    return () => { if (before?.isConnected && (!document.activeElement || document.activeElement === document.body || box?.contains(document.activeElement))) before.focus({ preventScroll: true }); };
  }, []);
  return ref;
}

export type PaperStep = { key: string; title: string; state: "done" | "now" | "later"; who?: string; at?: string; note?: string };
const DOT = { done: "bg-emerald-600 text-white", now: "bg-amber-400 text-amber-950", later: "border border-slate-300 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900" };
export function StepList({ steps }: { steps: PaperStep[] }) {
  return <ol className="m-0 list-none p-0 text-xs" data-testid="step-list">{steps.map((s, i) => (
    <li key={s.key} className="relative flex gap-2.5 pb-4 last:pb-0">{i < steps.length - 1 && <i aria-hidden="true" className={`absolute start-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 ${s.state === "done" ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"}`} />}
      <span className={`z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${DOT[s.state]}`}>{s.state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}</span>
      <span className="min-w-0 pt-1"><b className={`block leading-snug ${s.state === "later" ? "font-semibold text-slate-600 dark:text-slate-400" : ""}`}>{s.title}</b>{s.who && <span className="mt-0.5 block text-slate-600 dark:text-slate-300">{s.who}</span>}{s.at && <span className="mt-0.5 block text-slate-600 dark:text-slate-400">{s.at}</span>}{s.note && <span className="mt-0.5 block font-semibold">{s.note}</span>}</span></li>))}</ol>;
}
export const SideCard = ({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) => <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"><h3 className="m-0 mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 text-[13px] font-bold dark:border-slate-800">{title}{right}</h3>{children}</section>;
/** Name and value, each pair with room of its own. */
export const Facts = ({ rows }: { rows: Array<[string, ReactNode]> }) => <dl className="m-0 space-y-3 text-xs">{rows.filter(([, v]) => v !== "" && v != null && v !== false).map(([k, v]) => <div key={k}><dt className="text-[11px] text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 mt-1 break-words text-[13px] font-semibold">{v}</dd></div>)}</dl>;

/** Shows and hides the steps beside the sheet. */
export const StepsButton = ({ lang, on, onPress }: { lang: string; on: boolean; onPress: () => void }) => <button type="button" data-testid="paper-steps" aria-pressed={on} onClick={onPress} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-400 px-3 text-xs font-bold ${on ? "bg-white text-blue-900" : "text-white hover:bg-blue-800"}`}><ListChecks className="h-4 w-4" />{t(lang as never, "com.where_now" as never, "Where It Is Now")}</button>;

export type PaperAction = { key: string; label: string; icon: ReactNode; onSelect: () => void; testId?: string };
/** One document opened over its register: the sheet in the middle, who has it and what happened to it at the side, every action in one menu. */
export function PaperView({ lang, title, sub, chip, actions, main, side, html, mark, children, foot, onClose, testId }: {
  lang: string; title: string; sub?: ReactNode; chip?: ReactNode; actions: PaperAction[]; /** the next thing to do with this paper */ main?: ReactNode; /** who has it and what happened; shown when it is asked for */ side?: ReactNode; /** left out when `children` are the sheets */ html?: () => Promise<string>; mark?: string; children?: ReactNode; foot?: ReactNode; onClose: () => void; testId: string;
}) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), [open, setOpen] = useState(false), [more, setMore] = useState(false);
  useBackCloses(onClose);
  useEscapeCloses(onClose, "[data-over-paper]");
  const box = useDialogFocus<HTMLDivElement>();
  if (typeof document === "undefined") return null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold";
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" data-full-page aria-modal="true" aria-label={title} data-testid={testId} dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="fixed inset-0 z-[70] overflow-y-auto outline-none bg-slate-100 p-3 !pb-24 text-slate-900 sm:p-4 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-[1110px] space-y-4">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-2xl bg-blue-900 px-3 py-2.5 text-white shadow-lg">
          <button type="button" data-testid="paper-back" onClick={onClose} className={`${btn} bg-white text-blue-900`}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tt("back", "Back")}</button>
          <div className="me-auto min-w-0 px-1.5"><h1 className="m-0 text-base font-bold leading-tight text-white">{title}</h1>{sub && <p className="m-0 text-xs text-blue-200">{sub}</p>}</div>
          {chip}{main}{side && <StepsButton lang={lang} on={more} onPress={() => setMore(!more)} />}
          <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" data-testid="paper-menu" aria-label={tt("more", "More")} className="grid h-9 w-9 place-items-center rounded-lg border border-blue-400 hover:bg-blue-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
            <PopoverContent align="end" className="z-[75] w-60 p-1.5 text-xs text-slate-900 dark:text-white">{actions.map((a) => <button key={a.key} type="button" data-testid={a.testId ?? `paper-${a.key}`} onClick={() => { setOpen(false); a.onSelect(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-slate-500">{a.icon}{a.label}</button>)}</PopoverContent></Popover>
        </header>
        <div className={more ? "grid items-start justify-center gap-4 lg:grid-cols-[270px_minmax(0,820px)]" : ""}>{more && <aside className="space-y-3">{side}</aside>}<div className="min-w-0 space-y-4">{children}{html && <PaperSheet lang={lang} html={html} mark={mark ?? ""} />}{foot}</div></div>
      </div>
    </div>, document.body);
}
