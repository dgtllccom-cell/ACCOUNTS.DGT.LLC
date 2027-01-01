"use client";

/**
 * The print window every paper of the ERP opens in (owner, 31 Dec 2026): the A4 page in the middle, Settings at the side with one on / off
 * switch for each part, then paper, text size and language. Print, PDF and WhatsApp go through the shared preview (printStore).
 */
import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, FileDown, MessageCircle, Printer, SlidersHorizontal, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";

const LANGS = [["en", "English"], ["ur", "اردو"], ["ps", "پښتو"], ["fa", "فارسی"], ["ar", "العربية"]] as const;
export const paperSmall = "grid h-[26px] min-w-7 place-items-center rounded-md border border-slate-300 bg-white px-1.5 text-sm font-bold text-slate-900 hover:bg-indigo-50 disabled:text-slate-400 disabled:hover:bg-white";
export const paperPick = "mt-1 block h-9 w-full rounded-lg border border-[#8fa0b8] bg-white px-2 text-[13px] font-semibold text-slate-900";
const choice = (on: boolean) => `min-h-[32px] rounded-[7px] border px-2.5 py-1 text-start text-xs font-semibold ${on ? "border-[#1b2660] bg-[#1b2660] text-white" : "border-slate-300 bg-white text-slate-900 hover:bg-indigo-50"}`;
export const paperBtn = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#6f83c4] bg-[#2b3a80] px-3 text-xs font-semibold text-white hover:bg-[#364892]";

/** On / off switch of one part, with room for its own controls at the end. */
export function SwitchRow({ label, on, onChange, children, testId }: { label: string; on: boolean; onChange: () => void; children?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-[34px] items-center gap-1.5 border-t border-[#edf1f6] pe-2.5 ps-3.5">
      <label className="flex min-h-[34px] flex-1 cursor-pointer items-center gap-2.5 text-[12.5px] font-medium">
        <input type="checkbox" role="switch" className="peer sr-only" checked={on} onChange={onChange} data-testid={testId} />
        <span aria-hidden className="relative h-[19px] w-[34px] shrink-0 rounded-full bg-slate-400 transition-colors after:absolute after:start-[3px] after:top-[2.5px] after:h-3.5 after:w-3.5 after:rounded-full after:bg-white after:transition-all peer-checked:bg-green-700 peer-checked:after:start-[17px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1d4ed8]" />{label}
      </label>{children}
    </div>
  );
}
export function Group({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <details open className="group" data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-2 border-t border-[#d5ddec] bg-[#eef2fb] px-3.5 py-2 text-[12.5px] font-bold text-[#1b2660] [&::-webkit-details-marker]:hidden"><span className="flex-1">{title}</span><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
      {children}
    </details>
  );
}

export function PaperWindow({ title, sub, html, landscape, onLandscape, zoom, onZoom, lang, onLang, onReset, onSend, onClose, children, testId, tools }: {
  title: string; /** number of the bill or account */ sub?: string; html: string; landscape: boolean; onLandscape: (v: boolean) => void; /** text size; left out when the paper sets its own */ zoom?: number; onZoom?: (v: number) => void;
  lang: string; onLang: (v: string) => void; onReset: () => void; onSend: (start?: "pdf" | "whatsapp") => void; onClose: () => void; /** the settings of this paper */ children: ReactNode; testId: string; /** more buttons beside PDF */ tools?: ReactNode;
}) {
  const s = useErpScreen("jbc");
  const [side, setSide] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  /* the paper keeps its A4 size and is scaled to the room it has */
  const room = useRef<HTMLDivElement | null>(null), frame = useRef<HTMLIFrameElement | null>(null);
  const [width, setWidth] = useState(0), [tall, setTall] = useState(0);
  const W = landscape ? 1123 : 794, H = landscape ? 794 : 1123;
  useLayoutEffect(() => {
    const el = room.current; if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth)); o.observe(el); setWidth(el.clientWidth);
    return () => o.disconnect();
  }, []);
  const measure = () => { const b = frame.current?.contentDocument?.body; if (b) setTall(b.scrollHeight); };
  const scale = Math.min(1.2, (width || W) / W), pages = Math.max(1, Math.ceil((tall - 4) / H));
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !printStore.getState().isOpen) onClose(); }; document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [onClose]);
  const z = zoom ?? 1;

  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} dir={s.dir} className="fixed inset-0 z-[95] flex flex-col gap-2.5 overflow-hidden bg-[#3a4663] p-3 text-slate-900 print:hidden" data-testid={`${testId}-documents`}>
      <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-[#1b2660] px-2.5 py-[7px] text-white">
        <button type="button" onClick={onClose} className={`${paperBtn} !border-white !bg-white !text-[#1b2660]`}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{s.t("back", "Back")}</button>
        <h1 className="m-0 me-auto text-sm font-bold">{title}{sub ? <> · <bdi>{sub}</bdi></> : null}</h1>
        <button type="button" aria-expanded={side} onClick={() => setSide((v) => !v)} className={`${paperBtn} ${side ? "!bg-white !text-[#1b2660]" : ""}`} data-testid={`${testId}-doc-settings`}><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />{s.t("settings", "Settings")}</button>
        <button type="button" onClick={() => onSend("pdf")} className={paperBtn}><FileDown className="h-3.5 w-3.5" aria-hidden />{s.t("pdf", "PDF")}</button>
        {tools}
        <button type="button" onClick={() => onSend("whatsapp")} className={paperBtn}><MessageCircle className="h-3.5 w-3.5" aria-hidden />{s.t("whatsapp", "WhatsApp")}</button>
        <button type="button" onClick={() => onSend()} className={`${paperBtn} !border-green-700 !bg-green-700 hover:!bg-green-800`} data-testid={`${testId}-doc-print`}><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
        <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className={`${paperBtn} w-8 justify-center !px-0`}><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 gap-3">
        {side ? (
          <aside aria-label={s.t("print_settings", "Print settings")} data-testid={`${testId}-doc-panel`} className="absolute inset-y-0 start-0 z-10 flex w-[min(312px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-[10px] bg-white shadow-2xl md:static md:w-[312px] md:shrink-0">
            <div className="flex items-center bg-[#1b2660] py-1.5 pe-2 ps-3.5 text-[13px] font-bold text-white"><span className="flex-1">{s.t("print_settings", "Print settings")}</span><button type="button" aria-label={s.t("close", "Close")} onClick={() => setSide(false)} className="grid h-7 w-7 place-items-center rounded-md hover:bg-white/15"><X className="h-4 w-4" aria-hidden /></button></div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {children}
              <Group title={s.t("group_page", "Paper, text size and language")}>
                <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("paper", "Paper")}</span><button type="button" aria-pressed={!landscape} className={choice(!landscape)} onClick={() => onLandscape(false)}>{s.t("portrait", "Portrait")}</button><button type="button" aria-pressed={landscape} className={choice(landscape)} onClick={() => onLandscape(true)}>{s.t("landscape", "Landscape")}</button></div>
                {zoom === undefined || !onZoom ? null : <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("text_size", "Text size")}</span><button type="button" className={paperSmall} disabled={z <= 0.7} aria-label={s.t("smaller", "Smaller text")} onClick={() => onZoom(Math.round((z - 0.1) * 10) / 10)}>A−</button><b dir="ltr">{Math.round(z * 100)}%</b><button type="button" className={paperSmall} disabled={z >= 1.4} aria-label={s.t("bigger", "Bigger text")} onClick={() => onZoom(Math.round((z + 0.1) * 10) / 10)}>A+</button></div>}
                <label className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("language", "Language")}</span><select value={lang} onChange={(e) => onLang(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900">{LANGS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              </Group>
            </div>
            <div className="flex gap-2 border-t border-[#d5ddec] px-3.5 py-2"><button type="button" onClick={onReset} className={`${choice(false)} flex-1 !text-center`}>{s.t("reset", "Reset")}</button><button type="button" onClick={() => setSide(false)} className={`${choice(false)} flex-1 !border-green-700 !bg-green-700 !text-center !text-white`}>{s.t("done", "Done")}</button></div>
          </aside>
        ) : null}
        <div ref={room} className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden" dir="ltr">
          <div className="mx-auto overflow-hidden bg-white shadow-xl" style={{ width: W * scale, height: H * pages * scale }}>
            <iframe ref={frame} title={title} srcDoc={html} onLoad={measure} className="block border-0 bg-white" style={{ width: W, height: H * pages, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
          </div>
        </div>
      </div>
    </div>, document.body);
}

/** What the user chose for one paper, kept in this browser. */
export function useKept<T extends object>(key: string, fresh: T): [T, (next: T) => void] {
  const [v, setV] = useState<T>(fresh);
  const base = useRef(fresh); base.current = fresh;
  useEffect(() => { try { const x = JSON.parse(window.localStorage.getItem(key) || "null"); setV({ ...base.current, ...(x && typeof x === "object" ? x : {}) }); } catch { setV(base.current); } }, [key]);
  return [v, (next) => { setV(next); try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private window */ } }];
}
