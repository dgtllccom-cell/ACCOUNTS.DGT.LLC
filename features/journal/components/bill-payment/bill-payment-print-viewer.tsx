"use client";

import { withPaperFonts } from "@/lib/print-templates/paper-fonts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, Settings2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchBranding, brandingName, type Branding } from "@/lib/branding/client";
import { printStore } from "@/lib/store/print-store";
import type { BillPaymentBill } from "@/lib/payments/bill-payment-model";
import {
  buildBillPaymentStatement, buildBillPaymentVoucher, cleanPrintSettings, entryColumnLabel, visibleEntryColumns, ENTRY_COLUMNS, PRINT_SECTIONS,
  type BillPrintInput, type BillPrintSettings, type EntryView, type PrintSection, type Say,
} from "@/lib/reports/bill-payment-prints";

const settingsKey = (side: string) => `bpe.print.v2.${side}`;
export type PrintTab = "statement" | "entry";

function readSettings(side: BillPaymentBill["side"]): BillPrintSettings {
  try { return cleanPrintSettings(JSON.parse(window.localStorage.getItem(settingsKey(side)) || "{}"), side); } catch { return cleanPrintSettings({}, side); }
}

/** The bill payment prints: Full payment print (A4), the bill's own order print, and the Entry voucher (A4 portrait). */
export function BillPaymentPrintViewer({ lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, tab: firstTab, entryIndex, start, orderLabel, onOrder, onClose }: {
  lang: string; dir: "rtl" | "ltr"; say: Say; bill: BillPaymentBill; entries: EntryView[]; showBranch: boolean;
  cards: BillPrintInput["cards"]; kindTitle: string; rateText: string; printedBy: string;
  tab: PrintTab; entryIndex: number; /** no viewer: the finished paper goes straight to the PDF download or to WhatsApp */ start?: "pdf" | "whatsapp"; orderLabel: string; onOrder: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<PrintTab>(firstTab);
  const [settings, setSettings] = useState<BillPrintSettings>(() => (typeof window === "undefined" ? cleanPrintSettings({}, bill.side) : readSettings(bill.side)));
  const [panel, setPanel] = useState(false);
  const [brand, setBrand] = useState<Branding | null>(null);
  const [branded, setBranded] = useState(false);
  useEffect(() => { let live = true; fetchBranding(bill.countryId ?? null).then((b) => { if (live) setBrand(b); }).catch(() => {}).finally(() => { if (live) setBranded(true); }); return () => { live = false; }; }, [bill.countryId]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const change = (next: Partial<BillPrintSettings>) => setSettings((cur) => {
    const value = { ...cur, ...next };
    try { window.localStorage.setItem(settingsKey(bill.side), JSON.stringify(value)); } catch { /* private mode: the choice lasts for this window */ }
    return value;
  });

  const html = useMemo(() => {
    const contact = [brand?.address, brand?.taxNumber ? `${say("trn", "TRN")} ${brand.taxNumber}` : "", brand?.phone, brand?.email].filter(Boolean).join(" · ");
    const input: BillPrintInput = {
      lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, settings,
      printedAt: new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      company: { name: brandingName(brand, lang) || brand?.legalName || "—", logoUrl: brand?.logoUrl, branchLine: [bill.branch, bill.branchCode ? `${say("branch_code", "Branch code")} ${bill.branchCode}` : ""].filter(Boolean).join(" · "), contact },
    };
    return tab === "entry" ? buildBillPaymentVoucher(input, Math.min(entryIndex, Math.max(0, entries.length - 1))) : buildBillPaymentStatement(input);
  }, [tab, brand, lang, dir, say, bill, entries, showBranch, cards, kindTitle, rateText, printedBy, settings, entryIndex]);

  const title = `${tab === "entry" ? say("p_entry", "Entry voucher") : kindTitle} · ${bill.billNo}`;
  const sent = useRef(false);
  useEffect(() => {
    if (!start || !branded || sent.current) return;
    sent.current = true;
    printStore.openPrint(html, title, { lang, start });
    onClose();
  }, [start, branded, html, title, lang, onClose]);

  // the A4 sheet is drawn at its real size and scaled to the window width
  const portrait = tab === "entry" || settings.paper === "portrait";
  const natural = portrait ? 794 : 1123;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(natural);
  const [height, setHeight] = useState(portrait ? 1123 : 794);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.min(1, width / natural);

  const button = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-extrabold text-slate-900 hover:bg-slate-50";
  const columns = visibleEntryColumns(bill, showBranch, []);
  const sectionLabel: Record<PrintSection, string> = {
    header: say("sec_header", "Company header (logo, name, address, TRN)"), branch: say("bill_details", "Bill details"), bill: say("sec_accounts", "Accounts"),
    pay: say("pay_balance", "Payment and balance"), goods: say("sec_goods", "Goods table"), entries: say("entries", "Payment entries"),
    signatures: say("sec_signatures", "Signatures"), footer: say("sec_footer", "Footer (page no.)"),
  };
  const toggle = <T extends string>(list: T[], key: T, on: boolean) => (on ? list.filter((k) => k !== key) : [...list, key]);
  if (start || typeof document === "undefined") return null;
  return createPortal(
    <div dir={dir} className={cn("fixed inset-0 z-[9500] overflow-auto bg-slate-700 px-3 py-4 sm:py-6", panel && "sm:pe-[316px]")} data-testid="bpe-print-viewer">
      <div className="mx-auto mb-3 flex max-w-[297mm] flex-wrap items-center gap-2">
        <div className="me-auto flex flex-wrap gap-2">
          <button type="button" data-testid="bpe-print-tab-statement" onClick={() => setTab("statement")} className={cn(button, tab === "statement" && "border-blue-900 bg-blue-900 text-white hover:bg-blue-900")}>{say("p_full", "Full payment print")}</button>
          <button type="button" data-testid="bpe-print-tab-order" onClick={onOrder} className={button}>{orderLabel}</button>
          <button type="button" data-testid="bpe-print-tab-entry" disabled={!entries.length} onClick={() => setTab("entry")} className={cn(button, "disabled:opacity-50", tab === "entry" && "border-blue-900 bg-blue-900 text-white hover:bg-blue-900")}>{say("p_entry", "Entry voucher")}</button>
        </div>
        <button type="button" data-testid="bpe-print-settings" onClick={() => setPanel(!panel)} className={button}><Settings2 className="h-4 w-4" />{say("p_settings", "Settings")}</button>
        <button type="button" onClick={onClose} className={button}><X className="h-4 w-4" />{say("close", "Close")}</button>
        <button type="button" data-testid="bpe-print-go" onClick={() => printStore.openPrint(html, title, { lang })}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-extrabold text-white hover:bg-blue-800"><Printer className="h-4 w-4" />{say("print", "Print")}</button>
      </div>
      <div ref={box} className="mx-auto w-full" style={{ maxWidth: natural }}>
        <div style={{ height: height * scale, overflow: "hidden" }}>
          <iframe title={kindTitle} srcDoc={withPaperFonts(html)} style={{ width: natural, height, border: 0, background: "#fff", transform: `scale(${scale})`, transformOrigin: dir === "rtl" ? "top right" : "top left" }}
            onLoad={(event) => { const doc = event.currentTarget.contentDocument; if (doc) setHeight(Math.max(portrait ? 1123 : 794, doc.documentElement.scrollHeight)); }} />
        </div>
      </div>
      {panel && (
        <aside className="fixed inset-y-0 end-0 z-[9510] w-full overflow-auto bg-slate-900 p-4 text-sm text-slate-200 sm:w-[300px]" data-testid="bpe-print-panel">
          <div className="flex items-center justify-between gap-2"><b className="text-base text-white">⚙ {say("p_settings_title", "Print settings")}</b>
            <button type="button" aria-label={say("close", "Close")} onClick={() => setPanel(false)} className="grid h-9 w-9 place-items-center rounded-lg bg-white text-slate-900"><X className="h-4 w-4" /></button></div>
          <h4 className="mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-blue-300">{say("paper", "Paper")}</h4>
          {(["landscape", "portrait"] as const).map((p) => (
            <label key={p} className="flex cursor-pointer items-center gap-2 py-1"><input type="radio" name="bpe-paper" className="h-4 w-4" checked={settings.paper === p} onChange={() => change({ paper: p })} />
              {p === "landscape" ? say("a4_landscape", "A4 landscape") : say("a4_portrait", "A4 portrait")}</label>
          ))}
          <h4 className="mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-blue-300">{say("show_sections", "Show sections")}</h4>
          {PRINT_SECTIONS.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 py-1"><input type="checkbox" className="h-4 w-4" checked={!settings.hideSections.includes(k)} onChange={(ev) => change({ hideSections: toggle(settings.hideSections, k, ev.target.checked) })} />{sectionLabel[k]}</label>
          ))}
          <h4 className="mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-blue-300">{say("entry_columns", "Payment entries columns")}</h4>
          {ENTRY_COLUMNS.filter((k) => columns.includes(k)).map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 py-1"><input type="checkbox" className="h-4 w-4" checked={!settings.hideColumns.includes(k)} onChange={(ev) => change({ hideColumns: toggle(settings.hideColumns, k, ev.target.checked) })} />{entryColumnLabel(say, bill, k).label}</label>
          ))}
          <h4 className="mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-blue-300">{say("lines", "Lines")}</h4>
          <label className="flex cursor-pointer items-center gap-2 py-1"><input type="checkbox" className="h-4 w-4" checked={settings.grid} onChange={(ev) => change({ grid: ev.target.checked })} />{say("table_lines", "Table lines (rows and columns)")}</label>
        </aside>
      )}
    </div>, document.body);
}
