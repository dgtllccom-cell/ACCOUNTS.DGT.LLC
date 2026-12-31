"use client";

/**
 * Print window of a bill: the paper in the middle and Settings at the side (owner, 31 Dec 2026). Settings, from the top: the invoice type
 * and its template (two dropdowns), the goods table, exporter and importer, reports / bank / terms, then paper and text size. Every part
 * of every paper has its own on / off switch; the notify party, addresses, bank details and terms are written here. Every paper of every
 * page keeps its own settings in this browser. Display only: the bill itself is never changed.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, FileDown, MessageCircle, Printer, SlidersHorizontal, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";
import type { BillCheck } from "@/lib/bill-check/model";
import {
  columnKey, documentColumns, documentName, documentParts, documentsOf, documentTitle, freshConfig, hasPacking, hasPrices, isPaper, renderDocument, shows, TEMPLATES, type DocConfig, type DocId, type DocTexts, type Part,
} from "@/lib/bill-check/documents";
import { renderBillCheckPrintHtml } from "@/lib/bill-check/print-html";
import { receiptSwitches, renderReceipt, renderTransferPaper, reportSwitches, transferSwitches, type Switch } from "@/lib/bill-check/transfer";
import { isLocal } from "@/lib/bill-check/sections";
import { sayIn } from "@/lib/bill-check/say";

const LANGS = [["en", "English"], ["ur", "اردو"], ["ps", "پښتو"], ["fa", "فارسی"], ["ar", "العربية"]] as const;
const read = <T,>(key: string, or: T): T => { try { const v = JSON.parse(window.localStorage.getItem(key) || "null"); return v && typeof v === "object" ? { ...or, ...v } : or; } catch { return or; } };
const keep = (key: string, v: unknown) => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } };

/** On / off switch of one part, with room for its own controls at the end. */
function SwitchRow({ label, on, onChange, children, testId }: { label: string; on: boolean; onChange: () => void; children?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-[34px] items-center gap-1.5 border-t border-[#edf1f6] pe-2.5 ps-3.5">
      <label className="flex min-h-[34px] flex-1 cursor-pointer items-center gap-2.5 text-[12.5px] font-medium">
        <input type="checkbox" role="switch" className="peer sr-only" checked={on} onChange={onChange} data-testid={testId} />
        <span aria-hidden className="relative h-[19px] w-[34px] shrink-0 rounded-full bg-slate-400 transition-colors after:absolute after:start-[3px] after:top-[2.5px] after:h-3.5 after:w-3.5 after:rounded-full after:bg-white after:transition-all peer-checked:bg-green-700 peer-checked:after:start-[17px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#1d4ed8]" />{label}
      </label>{children}
    </div>
  );
}
function Group({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <details open className="group" data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-2 border-t border-[#d5ddec] bg-[#eef2fb] px-3.5 py-2 text-[12.5px] font-bold text-[#1b2660] [&::-webkit-details-marker]:hidden"><span className="flex-1">{title}</span><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /></summary>
      {children}
    </details>
  );
}

export function PrintDocuments({ check, load, onClose, reportHidden, more, start, transfer }: { check: BillCheck; load?: number; /** opened from the transfer page: its paper and the two receipts come first */ transfer?: boolean; /** the paper to open with */ start?: DocId; onClose: () => void; /** further documents of the page that opened the window */ more?: ReactNode; reportHidden: (sectionId: string, column: { key: string; off?: boolean }) => boolean }) {
  const s = useErpScreen("jbc");
  const docs = useMemo(() => documentsOf(check, transfer), [check, transfer]);
  const [doc, setDoc] = useState<DocId>(start ?? (load === undefined ? docs[0] : "packing"));
  const [lang, setLang] = useState<string>(s.lang);
  const [side, setSide] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  const cfgKey = `erp_jbc_doc:${check.row.kind}:${doc}`, billKey = `erp_jbc_text:${check.row.id}`, paperKey = `erp_jbc_text:${check.row.kind}:${doc}`;
  const [cfg, setCfg] = useState<DocConfig>(() => freshConfig(doc));
  const [billText, setBillText] = useState<DocTexts>({});
  const [paperText, setPaperText] = useState<DocTexts>({});
  useEffect(() => { setCfg(read(cfgKey, freshConfig(doc))); setBillText(read(billKey, {})); setPaperText(read(paperKey, {})); }, [cfgKey, billKey, paperKey, doc]);
  const change = (next: DocConfig) => { setCfg(next); keep(cfgKey, next); };
  const say = useMemo(() => sayIn(lang), [lang]), shown = useMemo(() => sayIn(s.lang), [s.lang]);
  const printedAt = useMemo(() => new Date().toISOString().slice(0, 16).replace("T", " "), []);
  const draw = useCallback((l: string, c: DocConfig) => {
    const on = (x: { key: string; off?: boolean }) => shows(c, x.key, x.off);
    if (doc === "report") return renderBillCheckPrintHtml(check, sayIn(l), { orientation: c.landscape ? "landscape" : "portrait", printedAt, hidden: reportHidden, off: (key) => !shows(c, key) });
    if (doc === "transfer") return renderTransferPaper(check, sayIn(l), on, c);
    if (doc === "receipt_dr" || doc === "receipt_cr") return renderReceipt(check, doc === "receipt_dr" ? "DR" : "CR", sayIn(l), on, c);
    return renderDocument(check, doc, sayIn(l), c, { ...paperText, ...billText }, load);
  }, [check, doc, printedAt, reportHidden, paperText, billText, load]);
  const html = useMemo(() => draw(lang, cfg), [draw, lang, cfg]);

  /* the paper keeps its A4 size and is scaled to the room it has */
  const room = useRef<HTMLDivElement | null>(null), frame = useRef<HTMLIFrameElement | null>(null);
  const [width, setWidth] = useState(0), [tall, setTall] = useState(0);
  const W = cfg.landscape ? 1123 : 794, H = cfg.landscape ? 794 : 1123;
  useLayoutEffect(() => {
    const el = room.current; if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth)); o.observe(el); setWidth(el.clientWidth);
    return () => o.disconnect();
  }, []);
  const measure = () => { const b = frame.current?.contentDocument?.body; if (b) setTall(b.scrollHeight); };
  const scale = Math.min(1.2, (width || W) / W), pages = Math.max(1, Math.ceil((tall - 4) / H));

  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !printStore.getState().isOpen) onClose(); }; document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [onClose]);
  const title = documentTitle(check, doc, shown), name = `${documentTitle(check, doc, sayIn("en")).replace(/[^A-Za-z0-9]+/g, "-")}-${check.row.bookingNo}${load === undefined ? "" : `-${load + 1}`}`;
  const send = (start?: "pdf" | "whatsapp") => printStore.openPrint(html, name, { lang, start, formKey: `journal|bill-check|${doc}`, rebuild: ({ lang: l, orientation }) => draw(l, { ...cfg, landscape: orientation === "landscape" }) });

  const btn = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#6f83c4] bg-[#2b3a80] px-3 text-xs font-semibold text-white hover:bg-[#364892]";
  const small = "grid h-[26px] min-w-7 place-items-center rounded-md border border-slate-300 bg-white px-1.5 text-sm font-bold text-slate-900 hover:bg-indigo-50 disabled:text-slate-400 disabled:hover:bg-white";
  const choice = (on: boolean) => `min-h-[32px] rounded-[7px] border px-2.5 py-1 text-start text-xs font-semibold ${on ? "border-[#1b2660] bg-[#1b2660] text-white" : "border-slate-300 bg-white text-slate-900 hover:bg-indigo-50"}`;
  const pick = "mt-1 block h-9 w-full rounded-lg border border-[#8fa0b8] bg-white px-2 text-[13px] font-semibold text-slate-900";
  const flip = (key: string, off?: boolean) => change({ ...cfg, on: { ...cfg.on, [key]: !shows(cfg, key, off) } });
  const parts = documentParts(check, doc, shown);
  const partRow = (p: Part) => {
    const on = shows(cfg, p.key, p.off), value = p.text === "bill" ? billText[p.key] ?? (p.key === "notify" ? check.notify : "") : paperText[p.key] ?? "";
    return (
      <div key={p.key}><SwitchRow label={p.label} on={on} onChange={() => flip(p.key, p.off)} testId={`jbc-sw-${p.key}`} />
        {p.text && on ? <textarea aria-label={p.label} value={value} rows={3} placeholder={s.t("write_here", "Write here")} className="mx-3.5 mb-2 block w-[calc(100%-28px)] resize-y rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
          onChange={(e) => { if (p.text === "bill") { const next = { ...billText, [p.key]: e.target.value }; setBillText(next); keep(billKey, next); } else { const next = { ...paperText, [p.key]: e.target.value }; setPaperText(next); keep(paperKey, next); } }} /> : null}</div>
    );
  };
  const switches = (list: Switch[]) => list.map((x) => <SwitchRow key={x.key} label={x.label} on={shows(cfg, x.key, x.off)} onChange={() => flip(x.key, x.off)} testId={`jbc-sw-${x.key}`} />);
  const columnRows = (pack: boolean, heading: string) => <Group title={heading} testId={`jbc-group-${pack ? "packing" : "goods"}`}>{documentColumns(check, pack, shown).map((x) => {
    const key = columnKey(pack, x.key), on = shows(cfg, key, x.off), w = cfg.w[key] ?? 0;
    return <SwitchRow key={key} label={x.label} on={on} onChange={() => flip(key, x.off)} testId={`jbc-sw-${key}`}>
      {on ? <><button type="button" className={small} disabled={w <= -1} aria-label={`${s.t("narrower", "Narrower")} ${x.label}`} onClick={() => change({ ...cfg, w: { ...cfg.w, [key]: w - 1 } })}>−</button><button type="button" className={small} disabled={w >= 2} aria-label={`${s.t("wider", "Wider")} ${x.label}`} onClick={() => change({ ...cfg, w: { ...cfg.w, [key]: w + 1 } })}>+</button></> : null}</SwitchRow>;
  })}</Group>;

  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} dir={s.dir} className="fixed inset-0 z-[95] flex flex-col gap-2.5 overflow-hidden bg-[#3a4663] p-3 text-slate-900 print:hidden" data-testid="jbc-documents">
      <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-[#1b2660] px-2.5 py-[7px] text-white">
        <button type="button" onClick={onClose} className={`${btn} !border-white !bg-white !text-[#1b2660]`}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{s.t("back", "Back")}</button>
        <h1 className="m-0 me-auto text-sm font-bold">{title} · <bdi>{check.row.bookingNo}</bdi></h1>
        <button type="button" aria-expanded={side} onClick={() => setSide((v) => !v)} className={`${btn} ${side ? "!bg-white !text-[#1b2660]" : ""}`} data-testid="jbc-doc-settings"><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />{s.t("settings", "Settings")}</button>
        <button type="button" onClick={() => send("pdf")} className={btn}><FileDown className="h-3.5 w-3.5" aria-hidden />{s.t("pdf", "PDF")}</button>
        <button type="button" onClick={() => send("whatsapp")} className={btn}><MessageCircle className="h-3.5 w-3.5" aria-hidden />{s.t("whatsapp", "WhatsApp")}</button>
        <button type="button" onClick={() => send()} className={`${btn} !border-green-700 !bg-green-700 hover:!bg-green-800`}><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
        <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className={`${btn} w-8 justify-center !px-0`}><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 gap-3">
        {side ? (
          <aside aria-label={s.t("print_settings", "Print settings")} data-testid="jbc-doc-panel" className="absolute inset-y-0 start-0 z-10 flex w-[min(312px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-[10px] bg-white shadow-2xl md:static md:w-[312px] md:shrink-0">
            <div className="flex items-center bg-[#1b2660] py-1.5 pe-2 ps-3.5 text-[13px] font-bold text-white"><span className="flex-1">{s.t("print_settings", "Print settings")}</span><button type="button" aria-label={s.t("close", "Close")} onClick={() => setSide(false)} className="grid h-7 w-7 place-items-center rounded-md hover:bg-white/15"><X className="h-4 w-4" aria-hidden /></button></div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="grid gap-2.5 bg-[#eef2fb] px-3.5 py-3 text-xs font-bold text-[#1b2660]">
                <label>{s.t("invoice_type", "Invoice type")}<select value={doc} onChange={(e) => setDoc(e.target.value as DocId)} className={pick} data-testid="jbc-doc-type">{docs.map((x) => <option key={x} value={x}>{isPaper(x) ? documentTitle(check, x, shown) : documentName(x, shown)}</option>)}</select></label>
                {isPaper(doc) ? <label>{s.t("template", "Invoice / PDF template")}<select value={cfg.tpl ?? ""} onChange={(e) => change({ ...cfg, tpl: e.target.value || undefined })} className={pick} data-testid="jbc-doc-template"><option value="">{s.t("new_design", "New design")}</option>{TEMPLATES.map((x) => <option key={x.id} value={x.id}>{s.tGlobal(x.nameKey, x.id)}</option>)}</select></label> : null}
              </div>
              {more ? <div className="border-t border-[#d5ddec] px-1.5 py-1" data-testid="jbc-more-documents">{more}</div> : null}
              {isPaper(doc) ? <>
                {hasPrices(doc) ? columnRows(false, s.t("goods_table", "Goods table")) : null}{hasPacking(doc) ? columnRows(true, s.t("packing_table", "Packing table")) : null}
                <Group title={isLocal(check) ? s.t("group_seller", "Seller, buyer and addresses") : s.t("group_exporter", "Exporter, importer and addresses")}>{parts.top.map(partRow)}</Group>
                <Group title={s.t("group_reports", "Reports, bank and terms")}>{parts.low.map(partRow)}</Group>
              </> : <Group title={s.t("on_page", "What is on the page")}>{switches(doc === "transfer" ? transferSwitches(check, shown, true) : doc === "report" ? reportSwitches(check, shown) : receiptSwitches(shown))}</Group>}
              <Group title={s.t("group_page", "Paper, text size and language")}>
                <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("paper", "Paper")}</span><button type="button" aria-pressed={!cfg.landscape} className={choice(!cfg.landscape)} onClick={() => change({ ...cfg, landscape: false })}>{s.t("portrait", "Portrait")}</button><button type="button" aria-pressed={cfg.landscape} className={choice(cfg.landscape)} onClick={() => change({ ...cfg, landscape: true })}>{s.t("landscape", "Landscape")}</button></div>
                {!isPaper(doc) ? null : <div className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("text_size", "Text size")}</span><button type="button" className={small} disabled={cfg.z <= 0.7} aria-label={s.t("smaller", "Smaller text")} onClick={() => change({ ...cfg, z: Math.round((cfg.z - 0.1) * 10) / 10 })}>A−</button><b dir="ltr">{Math.round(cfg.z * 100)}%</b><button type="button" className={small} disabled={cfg.z >= 1.4} aria-label={s.t("bigger", "Bigger text")} onClick={() => change({ ...cfg, z: Math.round((cfg.z + 0.1) * 10) / 10 })}>A+</button></div>}
                <label className="flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold"><span className="flex-1">{s.t("language", "Language")}</span><select value={lang} onChange={(e) => setLang(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900">{LANGS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              </Group>
            </div>
            <div className="flex gap-2 border-t border-[#d5ddec] px-3.5 py-2"><button type="button" onClick={() => change(freshConfig(doc))} className={`${choice(false)} flex-1 !text-center`}>{s.t("reset", "Reset")}</button><button type="button" onClick={() => setSide(false)} className={`${choice(false)} flex-1 !border-green-700 !bg-green-700 !text-center !text-white`}>{s.t("done", "Done")}</button></div>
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
