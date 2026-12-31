"use client";

/**
 * Print window of a bill: the paper in the middle and Settings at the side (owner, 31 Dec 2026). Settings, from the top: the invoice type
 * and its template (two dropdowns), the goods table, exporter and importer, reports / bank / terms, then paper and text size. Every part
 * of every paper has its own on / off switch; the notify party, addresses, bank details and terms are written here. Every paper of every
 * page keeps its own settings in this browser. Display only: the bill itself is never changed.
 */
import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Group, paperPick, paperSmall, PaperWindow, SwitchRow } from "@/components/design/paper-window";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";
import type { BillCheck } from "@/lib/bill-check/model";
import {
  columnKey, documentColumns, documentName, documentParts, documentsOf, documentTitle, freshConfig, hasPacking, hasPrices, isPaper, ownProforma, proformaSwitches, renderDocument, shows, TEMPLATES, type DocConfig, type DocId, type DocTexts, type Part,
} from "@/lib/bill-check/documents";
import { renderBillCheckPrintHtml } from "@/lib/bill-check/print-html";
import { receiptSwitches, renderReceipt, renderTransferPaper, reportSwitches, transferSwitches, type Switch } from "@/lib/bill-check/transfer";
import { isLocal } from "@/lib/bill-check/sections";
import { sayIn } from "@/lib/bill-check/say";

const read = <T,>(key: string, or: T): T => { try { const v = JSON.parse(window.localStorage.getItem(key) || "null"); return v && typeof v === "object" ? { ...or, ...v } : or; } catch { return or; } };
const keep = (key: string, v: unknown) => { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } };

export function PrintDocuments({ check, load, onClose, reportHidden, more, start, transfer }: { check: BillCheck; load?: number; /** opened from the transfer page: its paper and the two receipts come first */ transfer?: boolean; /** the paper to open with */ start?: DocId; onClose: () => void; /** further documents of the page that opened the window */ more?: ReactNode; reportHidden: (sectionId: string, column: { key: string; off?: boolean }) => boolean }) {
  const s = useErpScreen("jbc");
  const docs = useMemo(() => documentsOf(check, transfer), [check, transfer]);
  const [doc, setDoc] = useState<DocId>(start ?? (load === undefined ? docs[0] : "packing"));
  const [lang, setLang] = useState<string>(s.lang);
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

  const title = documentTitle(check, doc, shown), name = `${documentTitle(check, doc, sayIn("en")).replace(/[^A-Za-z0-9]+/g, "-")}-${check.row.bookingNo}${load === undefined ? "" : `-${load + 1}`}`;
  const send = (start?: "pdf" | "whatsapp") => printStore.openPrint(html, name, { lang, start, formKey: `journal|bill-check|${doc}`, rebuild: ({ lang: l, orientation }) => draw(l, { ...cfg, landscape: orientation === "landscape" }) });

  const flip = (key: string, off?: boolean) => change({ ...cfg, on: { ...cfg.on, [key]: !shows(cfg, key, off) } });
  const own = ownProforma(doc, cfg) ? proformaSwitches(s.lang) : null, parts = own ?? documentParts(check, doc, shown);
  const partRow = (p: Part) => {
    const on = shows(cfg, p.key, p.off), value = p.text === "bill" ? billText[p.key] ?? (p.key === "notify" ? check.notify : "") : paperText[p.key] ?? "";
    return (
      <div key={p.key}><SwitchRow label={p.label} on={on} onChange={() => flip(p.key, p.off)} testId={`jbc-sw-${p.key}`} />
        {p.text && on ? <textarea aria-label={p.label} value={value} rows={3} placeholder={s.t("write_here", "Write here")} className="mx-3.5 mb-2 block w-[calc(100%-28px)] resize-y rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
          onChange={(e) => { if (p.text === "bill") { const next = { ...billText, [p.key]: e.target.value }; setBillText(next); keep(billKey, next); } else { const next = { ...paperText, [p.key]: e.target.value }; setPaperText(next); keep(paperKey, next); } }} /> : null}</div>
    );
  };
  const switches = (list: Switch[]) => list.map((x) => <SwitchRow key={x.key} label={x.label} on={shows(cfg, x.key, x.off)} onChange={() => flip(x.key, x.off)} testId={`jbc-sw-${x.key}`} />);
  const columnRows = (pack: boolean, heading: string) => <Group title={heading} testId={`jbc-group-${pack ? "packing" : "goods"}`}>{(own?.columns ?? documentColumns(check, pack, shown)).map((x) => {
    const key = own ? x.key : columnKey(pack, x.key), on = shows(cfg, key, x.off), w = cfg.w[key] ?? 0;
    return <SwitchRow key={key} label={x.label} on={on} onChange={() => flip(key, x.off)} testId={`jbc-sw-${key}`}>
      {on ? <><button type="button" className={paperSmall} disabled={w <= -1} aria-label={`${s.t("narrower", "Narrower")} ${x.label}`} onClick={() => change({ ...cfg, w: { ...cfg.w, [key]: w - 1 } })}>−</button><button type="button" className={paperSmall} disabled={w >= 2} aria-label={`${s.t("wider", "Wider")} ${x.label}`} onClick={() => change({ ...cfg, w: { ...cfg.w, [key]: w + 1 } })}>+</button></> : null}</SwitchRow>;
  })}</Group>;

  return (
    <PaperWindow title={title} sub={check.row.bookingNo} html={html} landscape={cfg.landscape} onLandscape={(v) => change({ ...cfg, landscape: v })} zoom={isPaper(doc) ? cfg.z : undefined} onZoom={(z) => change({ ...cfg, z })} lang={lang} onLang={setLang} onReset={() => change(freshConfig(doc))} onSend={send} onClose={onClose} testId="jbc">
              <div className="grid gap-2.5 bg-[#eef2fb] px-3.5 py-3 text-xs font-bold text-[#1b2660]">
                <label>{s.t("invoice_type", "Invoice type")}<select value={doc} onChange={(e) => setDoc(e.target.value as DocId)} className={paperPick} data-testid="jbc-doc-type">{docs.map((x) => <option key={x} value={x}>{isPaper(x) ? documentTitle(check, x, shown) : documentName(x, shown)}</option>)}</select></label>
                {isPaper(doc) ? <label>{s.t("template", "Invoice / PDF template")}<select value={cfg.tpl ?? ""} onChange={(e) => change({ ...cfg, tpl: e.target.value || undefined })} className={paperPick} data-testid="jbc-doc-template"><option value="">{s.t("new_design", "New design")}</option>{TEMPLATES.map((x) => <option key={x.id} value={x.id}>{s.tGlobal(x.nameKey, x.id)}</option>)}</select></label> : null}
              </div>
              {more ? <div className="border-t border-[#d5ddec] px-1.5 py-1" data-testid="jbc-more-documents">{more}</div> : null}
              {isPaper(doc) ? <>
                {hasPrices(doc) ? columnRows(false, s.t("goods_table", "Goods table")) : null}{hasPacking(doc) ? columnRows(true, s.t("packing_table", "Packing table")) : null}
                <Group title={isLocal(check) ? s.t("group_seller", "Seller, buyer and addresses") : s.t("group_exporter", "Exporter, importer and addresses")}>{parts.top.map(partRow)}</Group>
                <Group title={s.t("group_reports", "Reports, bank and terms")}>{parts.low.map(partRow)}</Group>
              </> : <Group title={s.t("on_page", "What is on the page")}>{switches(doc === "transfer" ? transferSwitches(check, shown, true) : doc === "report" ? reportSwitches(check, shown) : receiptSwitches(shown))}</Group>}
    </PaperWindow>
  );
}
