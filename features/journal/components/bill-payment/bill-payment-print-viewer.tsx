"use client";

import { withPaperFonts } from "@/lib/print-templates/paper-fonts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, MessageCircle, Printer, Settings2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchBranding, brandingName, type Branding } from "@/lib/branding/client";
import { t as tGlobal } from "@/lib/i18n/ui";
import { printStore } from "@/lib/store/print-store";
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import type { BillPaymentBill } from "@/lib/payments/bill-payment-model";
import { PAGE_GAP_PX, paginateDocument, paginatedSheetCss, unifyScreenAndPrintCss, MM_TO_PX } from "@/lib/reports/print-paginate";
import {
  buildBillPaymentStatement, cleanPrintSettings, entryColumnLabel, visibleEntryColumns, ENTRY_COLUMNS, PRINT_SECTIONS, PRINT_SIZES, PRINT_STYLES,
  type BillPrintInput, type BillPrintSettings, type EntryView, type PrintSection, type PrintSize, type PrintStyle, type Say,
} from "@/lib/reports/bill-payment-prints";
import { buildEntryReceipt, RECEIPT_SIDES, RECEIPT_TEMPLATES, type ReceiptSide, type ReceiptTemplate } from "@/lib/reports/payment-entry-receipts";

export type PrintTab = "statement" | "entry";
export type PrintStart = "pdf" | "whatsapp";
type Way = "portrait" | "landscape";
const settingsKey = (side: string) => `bpe.print.v2.${side}`;
const ENTRY_KEY = "bpe.entry-print.v1";
const ENTRY_SIZES = ["a4", "a5", "a6", "roll"] as const;
type EntrySize = (typeof ENTRY_SIZES)[number];
type EntrySettings = { template: ReceiptTemplate; side: ReceiptSide; size: EntrySize; way: Way };

/** upright width and height in mm */
const MM: Record<PrintSize | EntrySize, [number, number]> = { a3: [297, 420], a4: [210, 297], a5: [148, 210], a6: [105, 148], letter: [216, 279], roll: [80, 190] };
const NAME: Record<PrintSize | EntrySize, string> = { a3: "A3", a4: "A4", a5: "A5", a6: "A6", letter: "Letter", roll: "80 mm" };

function read<T>(key: string, clean: (value: any) => T): T {
  try { return clean(JSON.parse(window.localStorage.getItem(key) || "{}")); } catch { return clean({}); }
}
const keep = (key: string, value: unknown) => { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* the choice lasts for this window */ } };
const oneOf = <T extends string>(list: readonly T[], value: unknown, otherwise: T) => list.find((x) => x === value) ?? otherwise;

/** Everything about the print stands in one panel at the side: what, which look, which paper, what is on it. The sheet beside it is the print. */
export function BillPaymentPrintViewer({ lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, tab: firstTab, entryIndex, start, orderLabel, onOrder, onClose }: {
  lang: string; dir: "rtl" | "ltr"; say: Say; bill: BillPaymentBill; entries: EntryView[]; showBranch: boolean;
  cards: BillPrintInput["cards"]; kindTitle: string; rateText: string; printedBy: string;
  tab: PrintTab; entryIndex: number; /** no viewer: the finished paper goes straight to the PDF download or to WhatsApp */ start?: PrintStart; orderLabel: string; onOrder: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<PrintTab>(firstTab);
  const [index, setIndex] = useState(entryIndex);
  const [settings, setSettings] = useState<BillPrintSettings>(() => read(settingsKey(bill.side), (v) => cleanPrintSettings(v, bill.side)));
  // like the Cash Roznamcha: one entry prints for the party's account alone (DR on a purchase, CR on a sale) until another side is chosen
  const [one, setOne] = useState<EntrySettings>(() => read(ENTRY_KEY, (v) => ({
    template: oneOf(RECEIPT_TEMPLATES, v?.template, "roznamcha"), side: oneOf(RECEIPT_SIDES, v?.[`side_${bill.side}`], bill.side === "sales" ? "cr" : "dr"),
    size: oneOf(ENTRY_SIZES, v?.size, "a4"), way: oneOf(["portrait", "landscape"] as const, v?.way, "portrait"),
  })));
  const [panel, setPanel] = useState(true);
  const [brand, setBrand] = useState<Branding | null>(null);
  const [branded, setBranded] = useState(false);
  useEffect(() => { let live = true; fetchBranding(bill.countryId ?? null).then((b) => { if (live) setBrand(b); }).catch(() => {}).finally(() => { if (live) setBranded(true); }); return () => { live = false; }; }, [bill.countryId]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.focus(); }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !printStore.getState().isOpen) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const change = (next: Partial<BillPrintSettings>) => setSettings((now) => { const value = { ...now, ...next }; keep(settingsKey(bill.side), value); return value; });
  const changeOne = (next: Partial<EntrySettings>) => setOne((now) => {
    const value = { ...now, ...next };
    // the small slip belongs on the roll and the Roznamcha voucher on A4: choosing one brings the other
    if (next.size === "roll") value.template = "slip";
    else if (next.size && next.size !== "a4" && value.template === "roznamcha") value.template = "classic";
    if (next.template === "roznamcha") { value.size = "a4"; value.way = "portrait"; } else if (next.template && next.template !== "slip" && value.size === "roll") value.size = "a5";
    keep(ENTRY_KEY, { ...value, [`side_${bill.side}`]: value.side });
    return value;
  });

  const isEntry = tab === "entry" && entries.length > 0, entry = entries[Math.min(index, Math.max(0, entries.length - 1))];
  const size = isEntry ? one.size : settings.size, way: Way = isEntry ? (size === "roll" || one.template === "roznamcha" ? "portrait" : one.way) : settings.paper;
  const [short, long] = MM[size], sheetW = way === "landscape" ? long : short, sheetH = way === "landscape" ? short : long;
  const textScale = isEntry ? (size === "roll" ? 1 : size === "a6" ? (way === "portrait" ? 0.75 : 0.72) : 1) : Math.min(1.35, sheetW / (way === "landscape" ? 297 : 210));
  const plainA4 = size === "a4";

  const html = useMemo(() => {
    const printedAt = new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const name = brandingName(brand, lang) || brand?.legalName || "—", tax = brand?.taxNumber ? `${say("trn", "TRN")} ${brand.taxNumber}` : "";
    const branchLine = [bill.branch, bill.branchCode ? `${say("branch_code", "Branch code")} ${bill.branchCode}` : ""].filter(Boolean).join(" · ");
    if (isEntry) return buildEntryReceipt({
      lang, dir, say, bill, entry, kindTitle, printedBy, printedAt, side: one.side, narrow: way === "portrait" && (size === "a5" || size === "a6"), amountWords: documentAmountInWords(entry.amount, bill.billCurrency, lang),
      company: { name, logoUrl: brand?.logoUrl, branchLine: bill.branch, contact: [tax, brand?.phone].filter(Boolean).join(" · ") },
      voucherCompany: { name, nameLocal: brand?.companyNameByLang?.ar, address: brand?.address, phone: brand?.phone, email: brand?.email, taxNumber: brand?.taxNumber, logoUrl: brand?.logoUrl }, countryIso2: /pakistan/i.test(bill.country) ? "PK" : null,
    }, one.template, size === "roll");
    return buildBillPaymentStatement({
      lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, settings, printedAt,
      company: { name, logoUrl: brand?.logoUrl, branchLine, contact: [brand?.address, tax, brand?.phone, brand?.email].filter(Boolean).join(" · ") },
    });
  }, [isEntry, entry, brand, lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, settings, one, size, way]);

  const title = `${isEntry ? (bill.side === "sales" ? say("receipt_voucher", "Receipt voucher") : say("payment_voucher", "Payment voucher")) : kindTitle} · ${isEntry ? entry.serial : bill.billNo}`;
  const send = (what: "print" | PrintStart) => printStore.openPrint(html, title, { lang, start: what, ...(plainA4 ? {} : { sheet: { w: sheetW, h: sheetH, scale: textScale } }) });
  const sent = useRef(false);
  useEffect(() => {
    if (!start || !branded || sent.current) return;
    sent.current = true;
    send(start);
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the company is known
  }, [start, branded, html]);

  // the sheet is drawn at its real size, cut into the pages it prints on, and scaled to the space beside the panel
  const naturalW = sheetW * MM_TO_PX, naturalH = sheetH * MM_TO_PX;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(naturalW), [height, setHeight] = useState(naturalH);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const scale = Math.min(size === "a4" || size === "a3" || size === "letter" ? 1 : 1.35, width / naturalW);
  async function draw(frame: HTMLIFrameElement) {
    const doc = frame.contentDocument;
    if (!doc?.body) return;
    if (!doc.documentElement.hasAttribute("data-erp-paginate")) { setHeight(Math.max(naturalH, doc.documentElement.scrollHeight)); return; }
    try {
      unifyScreenAndPrintCss(doc);
      await doc.fonts?.ready;
      const marginMm = plainA4 ? undefined : sheetW < 120 ? 4 : 6, sheet = plainA4 ? null : { w: sheetW, h: sheetH };
      const style = doc.createElement("style");
      style.setAttribute("data-erp-sheet-css", "true");
      style.textContent = paginatedSheetCss(way, { rtl: dir === "rtl", scope: "body", sheet, marginMm });
      doc.head.appendChild(style);
      const pages = paginateDocument(doc, { orientation: way, sheet, marginMm, textScale: plainA4 ? undefined : textScale, autoText: plainA4, rtl: dir === "rtl", root: doc.body,
        pageLabel: (n, all) => tGlobal(lang, "pdfprev.page_of" as never, "Page {current} of {total}").replace("{current}", String(n)).replace("{total}", String(all)) }).pageCount;
      setHeight(pages * naturalH + (pages - 1) * PAGE_GAP_PX);
    } catch { setHeight(Math.max(naturalH, doc.documentElement.scrollHeight)); }
  }

  const columns = visibleEntryColumns(bill, showBranch, []);
  const sectionLabel: Record<PrintSection, string> = {
    header: say("sec_header", "Company header (logo, name, address, TRN)"), branch: say("bill_details", "Bill details"), bill: say("sec_accounts", "Accounts"),
    pay: say("payment_c", "Payment"), goods: say("sec_goods", "Goods table"), entries: say("entries", "Payment entries"),
    signatures: say("sec_signatures", "Signatures"), footer: say("sec_footer", "Footer (page no.)"),
  };
  const styleLabel: Record<PrintStyle, string> = { colour: say("tpl_modern", "Colour"), plain: say("tpl_plain", "Black and white"), green: say("tpl_green", "Green"), compact: say("tpl_compact", "Compact") };
  const receiptLabel: Record<ReceiptTemplate, string> = { roznamcha: say("tpl_roznamcha", "Cash Roznamcha voucher"), classic: say("tpl_classic", "Classic"), modern: say("tpl_modern", "Colour"), two: say("tpl_two", "Two copies"), slip: say("tpl_slip", "Small slip") };
  const sideLabel: Record<ReceiptSide, string> = { dr: `DR · ${say("debit", "Debit")}`, cr: `CR · ${say("credit", "Credit")}`, both: say("both_sides", "DR + CR") };
  const toggle = <T extends string>(list: T[], key: T, on: boolean) => (on ? list.filter((k) => k !== key) : [...list, key]);
  if (start || typeof document === "undefined") return null;

  const head = (text: string) => <h3 className="mb-1.5 mt-4 text-xs font-bold text-blue-200 first:mt-0">{text}</h3>;
  const pill = (on: boolean) => cn("min-h-11 rounded-md border px-2 text-[13px] font-semibold md:min-h-9", on ? "border-blue-500 bg-blue-600 text-white" : "border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700");
  const choice = <T extends string>(id: string, list: readonly T[], now: T, label: (x: T) => string, pick: (x: T) => void, across = "grid-cols-2") => (
    <div role="group" className={cn("grid gap-1.5", across)}>{list.map((x) => <button key={x} type="button" aria-pressed={now === x} data-testid={`${id}-${x}`} className={pill(now === x)} onClick={() => pick(x)}>{label(x)}</button>)}</div>
  );
  const check = (key: string, text: string, on: boolean, set: (on: boolean) => void) => <label key={key} className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" className="h-4 w-4" checked={on} onChange={(ev) => set(ev.target.checked)} />{text}</label>;
  const wide = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-[13px] font-bold md:min-h-10";
  return createPortal(
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} dir={dir} data-testid="bpe-print-viewer" className="fixed inset-0 z-[9500] flex flex-col bg-slate-700 outline-none md:flex-row">
      <aside className={cn("flex min-h-0 shrink-0 flex-col bg-slate-900 text-slate-100 md:h-full md:w-[300px]", panel ? "h-[58%]" : "h-auto")} data-testid="bpe-print-panel">
        <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-2"><Settings2 className="h-4 w-4" /><b className="flex-1 text-sm">{say("p_settings_title", "Print settings")}</b>
          <button type="button" data-testid="bpe-print-settings" aria-expanded={panel} onClick={() => setPanel(!panel)} className={cn(pill(false), "md:hidden")}>{say("p_settings", "Settings")}</button>
          <button type="button" data-testid="bpe-print-close" aria-label={say("close", "Close")} onClick={onClose} className="grid h-10 w-10 place-items-center rounded-md hover:bg-slate-700"><X className="h-5 w-5" /></button></div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto px-3 py-3", !panel && "hidden md:block")}>
          {head(say("what_print", "What to print"))}
          <div className="grid gap-1.5">
            <button type="button" aria-pressed={!isEntry} data-testid="bpe-print-tab-statement" className={pill(!isEntry)} onClick={() => setTab("statement")}>{say("p_full", "Full payment print")}</button>
            <button type="button" aria-pressed={isEntry} disabled={!entries.length} data-testid="bpe-print-tab-entry" className={cn(pill(isEntry), "disabled:opacity-50")} onClick={() => setTab("entry")}>{say("one_payment", "One payment")}</button>
            <button type="button" data-testid="bpe-print-tab-order" className={pill(false)} onClick={onOrder}>{orderLabel}</button>
          </div>
          {isEntry && <>
            {head(say("which_payment", "Which payment"))}
            <select data-testid="bpe-print-entry" aria-label={say("which_payment", "Which payment")} value={Math.min(index, entries.length - 1)} onChange={(event) => setIndex(Number(event.target.value))} className="h-11 w-full rounded-md border border-slate-600 bg-slate-800 px-2 text-base text-white md:h-9 md:text-[13px]">
              {entries.map((x, n) => <option key={x.id} value={n}>{x.serial} · {x.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} {bill.billCurrency}</option>)}
            </select>
            {head(say("which_account", "Which account"))}
            {choice("bpe-print-side", RECEIPT_SIDES, one.side, (x) => sideLabel[x], (side) => changeOne({ side }), "grid-cols-3")}
          </>}
          {head(say("template", "Template"))}
          {isEntry ? choice("bpe-print-template", RECEIPT_TEMPLATES, one.template, (x) => receiptLabel[x], (template) => changeOne({ template }))
            : choice("bpe-print-style", PRINT_STYLES, settings.style, (x) => styleLabel[x], (style) => change({ style }))}
          {head(say("paper", "Paper"))}
          {isEntry ? choice("bpe-print-size", ENTRY_SIZES, one.size, (x) => NAME[x], (next) => changeOne({ size: next }), "grid-cols-4") : choice("bpe-print-size", PRINT_SIZES, settings.size, (x) => NAME[x], (next) => change({ size: next }), "grid-cols-4")}
          {!(isEntry && (size === "roll" || one.template === "roznamcha")) && <div className="mt-1.5">{choice("bpe-print-way", ["portrait", "landscape"] as const, way, (x) => (x === "portrait" ? say("upright", "Upright") : say("sideways", "Sideways")), (next) => (isEntry ? changeOne({ way: next }) : change({ paper: next })))}</div>}
          {!isEntry && <>
            {head(say("show_sections", "Show sections"))}
            {PRINT_SECTIONS.map((k) => check(k, sectionLabel[k], !settings.hideSections.includes(k), (on) => change({ hideSections: toggle(settings.hideSections, k, on) })))}
            {head(say("entry_columns", "Payment entries columns"))}
            {ENTRY_COLUMNS.filter((k) => columns.includes(k)).map((k) => check(k, entryColumnLabel(say, bill, k).label, !settings.hideColumns.includes(k), (on) => change({ hideColumns: toggle(settings.hideColumns, k, on) })))}
            {head(say("lines", "Lines"))}
            {check("grid", say("table_lines", "Table lines (rows and columns)"), settings.grid, (on) => change({ grid: on }))}
          </>}
        </div>
        <div className="grid grid-cols-2 gap-1.5 border-t border-slate-700 p-3">
          <button type="button" data-testid="bpe-print-go" onClick={() => send("print")} className={cn(wide, "col-span-2 bg-blue-600 text-white hover:bg-blue-500")}><Printer className="h-4 w-4" />{say("print", "Print")}</button>
          <button type="button" data-testid="bpe-print-pdf" onClick={() => send("pdf")} className={cn(wide, "border border-slate-600 bg-slate-800 hover:bg-slate-700")}><FileText className="h-4 w-4" />{say("download_pdf", "Download PDF")}</button>
          <button type="button" data-testid="bpe-print-whatsapp" onClick={() => send("whatsapp")} className={cn(wide, "border border-slate-600 bg-slate-800 hover:bg-slate-700")}><MessageCircle className="h-4 w-4" />{say("whatsapp", "WhatsApp")}</button>
        </div>
      </aside>
      <div className="min-h-0 min-w-0 flex-1 overflow-auto p-3 md:p-6">
        <div ref={box} className="mx-auto w-full" style={{ maxWidth: naturalW * 1.35 }}>
          <div className="mx-auto" style={{ width: naturalW * scale, height: height * scale, overflow: "hidden" }}>
            <iframe key={`${tab}-${size}-${way}`} title={title} srcDoc={withPaperFonts(html)} onLoad={(event) => { void draw(event.currentTarget); }}
              style={{ width: naturalW, height, border: 0, background: "transparent", transform: `scale(${scale})`, transformOrigin: dir === "rtl" ? "top right" : "top left" }} />
          </div>
        </div>
      </div>
    </div>, document.body);
}
