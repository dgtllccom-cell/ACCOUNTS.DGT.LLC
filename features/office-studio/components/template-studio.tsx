"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutTemplate, Maximize2, Minimize2, Minus, Plus, Printer, Save, Trash2, ZoomIn } from "lucide-react";
import { PRINT_CATEGORIES, PRINT_DOCUMENTS, columnsFor, documentTitle, findDocumentKind } from "@/lib/print-templates/documents";
import { PRINT_DESIGNS } from "@/lib/print-templates/designs";
import { CUSTOM_PAPER, PAPERS, sheetSize } from "@/lib/print-templates/paper";
import { chosenColumns, defaultOptions, renderPrintDocument } from "@/lib/print-templates/render";
import { blankDocument, sampleDocument } from "@/lib/print-templates/samples";
import type { PaginateReport } from "@/lib/print-templates/paginate";
import type { PrintDocument, PrintLang, PrintOptions } from "@/lib/print-templates/types";
import { PRINT_LANGS, printName } from "@/lib/i18n/print-documents";
import { translateHeader } from "@/lib/i18n/table-headers";
import { studioWord, type StudioWordKey } from "@/lib/i18n/office-studio";
import { qrCodeSvgMarkup } from "@/lib/qr/qr-core";
import { barcodeSvgMarkup } from "@/components/ui/barcode";
import { useCompany, useStudioWords } from "../use-studio";
import { currentFormDesign, keepFormDesignOnDevice } from "../use-form-design";
import { FORM_PAPERS, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, cleanFormDesign } from "@/lib/print-templates/form-design";
import { CompanyForm } from "./company-form";
import { DesignSketch } from "./design-sketch";
import { PrintPreview, type PrintPreviewHandle } from "./print-preview";
import { RealBillPrint } from "./real-bill-print";
import s from "../office-studio.module.css";

import { DemoTopBar, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
const LANG_NAMES: Record<PrintLang, string> = { en: "English", ur: "اردو", ar: "العربية", fa: "فارسی", ps: "پښتو" };
const SHOW: ReadonlyArray<[keyof PrintOptions, StudioWordKey]> = [["showHeader", "s_header"], ["showLogo", "s_logo"], ["showStamp", "s_stamp"], ["showQr", "s_qr"], ["showSignatures", "s_sign"], ["showPageNumbers", "s_pages"], ["showCutMarks", "s_cut"]];
const storeKey = (kind: string) => `erp-print-template:${kind}`;

const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 40).slice(0, 30) : undefined);

function savedOptions(kind: string, lang: PrintLang): PrintOptions {
  const base = defaultOptions(kind, lang);
  try {
    const raw = localStorage.getItem(storeKey(kind));
    const saved = raw ? (JSON.parse(raw) as Partial<PrintOptions>) : null;
    if (!saved || typeof saved !== "object") return base;
    // only keys we know, only with the type they should have
    const entries = Object.entries(base).map(([key, value]) => { const v = (saved as Record<string, unknown>)[key]; return [key, typeof v === typeof value ? v : value]; });
    return { ...(Object.fromEntries(entries) as unknown as PrintOptions), customWidthMm: Number(saved.customWidthMm) || undefined, customHeightMm: Number(saved.customHeightMm) || undefined, hideColumns: texts(saved.hideColumns), addColumns: texts(saved.addColumns), lang };
  } catch { return base; }
}

type Props = { /** false: do not ask the ERP for the branch name */ useBranch?: boolean; /** open an ERP record instead of the sample */ document?: PrintDocument; canPrint?: boolean; initialKind?: string };

export function TemplateStudio({ useBranch = true, document: record, canPrint = true, initialKind = "tax-invoice" }: Props) {
  const { lang, dir, w } = useStudioWords();
  const [kindId, setKindId] = useState(record?.kind ?? initialKind);
  const kind = findDocumentKind(kindId);
  const [options, setOptions] = useState<PrintOptions>(() => defaultOptions(record?.kind ?? initialKind, lang));
  const mine = useCompany(options.lang, useBranch && !record);
  const { company } = mine;
  const [own, setOwn] = useState<PrintDocument | null>(record ?? null);
  const [tab, setTab] = useState<"layout" | "content" | "company">("layout");
  const [report, setReport] = useState<PaginateReport>({ pages: 1, overflow: false });
  const [message, setMessage] = useState("");
  const preview = useRef<PrintPreviewHandle>(null);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);
  const set = useCallback((patch: Partial<PrintOptions>) => setOptions((o) => ({ ...o, ...patch })), []);

  const screenLang = useRef(lang);
  screenLang.current = lang;
  useEffect(() => { setOptions(savedOptions(kindId, screenLang.current)); if (!record) setOwn(null); setMessage(""); }, [kindId, record]);
  // a document the ERP prints from real records opens in the design it prints in now (its form design), not a design of its own
  useEffect(() => {
    const key = findDocumentKind(kindId).formKey;
    if (!key) return;
    setTab((t) => (t === "content" ? "layout" : t));
    let live = true;
    void currentFormDesign(key).then((d) => {
      if (!live) return;
      setOptions((o) => ({ ...o, showQr: false, design: d.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : d.design, paper: d.paper, orientation: d.orientation ?? o.orientation, accent: d.accent ?? "", textSize: d.textSize, marginMm: d.marginMm, customWidthMm: d.customWidthMm, customHeightMm: d.customHeightMm, hideColumns: d.hideColumns, addColumns: d.addColumns }));
    }).catch(() => {});
    return () => { live = false; };
  }, [kindId]);
  // the paper follows the screen language until the user starts writing; typed text is never thrown away
  const writing = own !== null;
  useEffect(() => { if (!writing) set({ lang }); }, [lang, writing, set]);

  const shown = useMemo<PrintDocument>(() => {
    const base = own ? { ...own, company: record ? own.company : company } : sampleDocument(kindId, options.lang, company);
    const code = kind.family === "label" || kind.family === "card" ? base.fields?.find((f) => /^[\x21-\x7e]{3,24}$/.test(f.value))?.value ?? "" : "";
    return { ...base, qrSvg: base.qrSvg ?? (base.number ? qrCodeSvgMarkup(String(base.number)) : ""), barcodeSvg: base.barcodeSvg ?? (code ? barcodeSvgMarkup(code, { showText: false }) : ""), barcodeText: base.barcodeText ?? code };
  }, [own, record, company, kindId, kind.family, options.lang]);
  // sample figures can never leave the printer looking like a real document
  const html = useMemo(() => renderPrintDocument(shown, own ? options : { ...options, watermark: studioWord("sample", options.lang) }), [shown, own, options]);
  const size = sheetSize(options);
  const base = shown.columns ?? columnsFor(kind, options.lang);
  const [newColumn, setNewColumn] = useState("");
  const addColumn = () => { const t = newColumn.trim(); if (t && !options.addColumns?.includes(t)) set({ addColumns: [...(options.addColumns ?? []), t] }); setNewColumn(""); };
  const written = chosenColumns(own?.columns ?? [], { addColumns: options.addColumns });
  const many = kind.family === "label" || kind.family === "card";

  const save = () => {
    try {
      localStorage.setItem(storeKey(kindId), JSON.stringify({ ...options, watermark: undefined, lang: undefined }));
      // the ERP's own document then prints in this design too (its window, its Print button and the print preview)
      if (kind.formKey) {
        const d = cleanFormDesign({ design: options.design, paper: FORM_PAPERS.some((p) => p.id === options.paper) || options.paper === CUSTOM_PAPER ? options.paper : "a4", orientation: options.orientation, accent: options.accent || undefined, textSize: options.textSize, marginMm: options.marginMm, customWidthMm: options.customWidthMm, customHeightMm: options.customHeightMm, hideColumns: options.hideColumns, addColumns: options.addColumns });
        if (d) keepFormDesignOnDevice(kind.formKey, d);
      }
      setMessage(w("saved"));
    } catch { setMessage(w("save_failed")); }
  };
  const edit = (patch: Partial<PrintDocument>) => setOwn((d) => (d ? { ...d, ...patch } : d));
  const at = <T,>(list: T[] | undefined, i: number, value: T) => (list ?? []).map((x, n) => (n === i ? value : x));

  return (
    <div className={s.root} dir={dir}>
      <DemoTopBar icon={<LayoutTemplate />} title={w("templates")}>
        <button type="button" className={demoGhostBtn} onClick={save}><Save aria-hidden="true" />{w("save_default")}</button>
        {canPrint && <button type="button" className={demoWhiteBtn} onClick={() => preview.current?.print()}><Printer aria-hidden="true" />{w("print")}</button>}
      </DemoTopBar>
      <p className={s.quiet} role="status" aria-live="polite" hidden={!message}>{message}</p>
      {!record && <RealBillPrint />}
      <div className={s.work}>
        <div className={s.panel}>
          <label className={s.f}>{w("document")}
            <select value={kindId} disabled={!!record} onChange={(e) => setKindId(e.target.value)}>
              {PRINT_CATEGORIES.map((c) => (
                <optgroup key={c} label={printName("c", c, lang)}>
                  {PRINT_DOCUMENTS.filter((d) => d.category === c).map((d) => <option key={d.id} value={d.id}>{documentTitle(d, lang)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <div className={s.seg} role="tablist">
            <button type="button" role="tab" aria-selected={tab === "layout"} className={s.b} onClick={() => setTab("layout")}>{w("layout")}</button>
            {!record && !kind.formKey && <button type="button" role="tab" aria-selected={tab === "content"} className={s.b} onClick={() => setTab("content")}>{w("content")}</button>}
            {!record && <button type="button" role="tab" aria-selected={tab === "company"} className={s.b} onClick={() => setTab("company")}>{w("company")}</button>}
          </div>

          {tab === "company" ? <CompanyForm value={company} isOwn={mine.isOwn} stored={mine.stored} onChange={mine.save} /> : tab === "layout" ? (
            <>
              <div className={s.dirs} role="group" aria-label={w("direction")}>
                <button type="button" className={s.b} aria-pressed={options.orientation === "portrait"} disabled={size.roll} onClick={() => set({ orientation: "portrait" })}><span className={s.up} />{w("portrait")}</button>
                <button type="button" className={s.b} aria-pressed={options.orientation === "landscape"} disabled={size.roll} onClick={() => set({ orientation: "landscape" })}><span className={s.wide} />{w("landscape")}</button>
              </div>
              <label className={s.f}>{w("paper")}
                <select value={options.paper} onChange={(e) => set({ paper: e.target.value })}>
                  {PAPERS.map((p) => <option key={p.id} value={p.id}>{translateHeader(lang, p.name)}</option>)}
                  <option value={CUSTOM_PAPER}>{w("custom")}</option>
                </select>
              </label>
              {options.paper === CUSTOM_PAPER && (
                <div className={s.two}>
                  <label className={s.f}>{w("width_mm")}<input type="number" inputMode="decimal" min={20} max={1200} value={options.customWidthMm ?? 210} onChange={(e) => set({ customWidthMm: Number(e.target.value) })} /></label>
                  <label className={s.f}>{w("height_mm")}<input type="number" inputMode="decimal" min={20} max={1200} value={options.customHeightMm ?? 297} onChange={(e) => set({ customHeightMm: Number(e.target.value) })} /></label>
                </div>
              )}
              <div className={s.f} role="group" aria-label={w("design")}>{w("design")}
                <div className={s.designs}>
                  {PRINT_DESIGNS.map((d) => <button key={d.id} type="button" className={s.d} aria-pressed={options.design === d.id} onClick={() => set({ design: d.id })}><DesignSketch design={d} />{printName("d", d.id, lang)}</button>)}
                </div>
              </div>
              <label className={s.f}>{w("language")}
                <select value={options.lang} disabled={!!own} onChange={(e) => set({ lang: e.target.value as PrintLang })}>{PRINT_LANGS.map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}</select>
              </label>
              <div className={s.two}>
                <label className={s.f}>{w("colour")}<input type="color" value={options.accent || PRINT_DESIGNS.find((d) => d.id === options.design)?.accent || "#111827"} onChange={(e) => set({ accent: e.target.value })} /></label>
                <button type="button" className={s.b} style={{ alignSelf: "end" }} disabled={!options.accent} onClick={() => set({ accent: "" })}>{w("design_colour")}</button>
                <label className={s.f}>{w("margin")}<input type="range" min={0} max={30} value={options.marginMm} onChange={(e) => set({ marginMm: Number(e.target.value) })} /></label>
                <label className={s.f}>{w("text_size")}<input type="range" min={80} max={130} step={5} value={options.textSize} onChange={(e) => set({ textSize: Number(e.target.value) })} /></label>
              </div>
              {many && <label className={s.f}>{w("per_sheet")}<select value={options.perSheet} onChange={(e) => set({ perSheet: Number(e.target.value) })}>{[1, 2, 4, 6, 8, 10, 12, 16, 24].map((n) => <option key={n}>{n}</option>)}</select></label>}
              <fieldset className={s.f} style={{ border: 0, margin: 0, padding: 0 }}><legend>{w("show")}</legend>
                <div className={s.checks}>{SHOW.filter(([key]) => key !== "showCutMarks" || many).map(([key, word]) => <label key={key} className={s.ck} style={{ fontWeight: 400 }}><input type="checkbox" checked={!!options[key]} onChange={(e) => set({ [key]: e.target.checked })} />{w(word)}</label>)}</div>
              </fieldset>
              {base.length > 0 && (
                <fieldset className={s.f} style={{ border: 0, margin: 0, padding: 0 }}><legend>{w("columns")}</legend>
                  <div className={s.checks}>
                    {base.map((c) => <label key={c.key} className={s.ck} style={{ fontWeight: 400 }}><input type="checkbox" checked={!options.hideColumns?.includes(c.key)} onChange={(e) => set({ hideColumns: e.target.checked ? options.hideColumns?.filter((k) => k !== c.key) : [...(options.hideColumns ?? []), c.key] })} />{c.label}</label>)}
                  </div>
                  {options.addColumns?.map((c) => <div key={c} className={s.pt}><bdi>{c}</bdi><button type="button" className={s.ib} aria-label={`${w("col_remove")} ${c}`} onClick={() => set({ addColumns: options.addColumns?.filter((x) => x !== c) })}><Trash2 aria-hidden="true" /></button></div>)}
                  {(options.addColumns?.length ?? 0) < 4 && <form className={s.seg} onSubmit={(e) => { e.preventDefault(); addColumn(); }}><input style={{ flex: 1 }} maxLength={40} aria-label={w("col_new")} placeholder={w("col_new")} value={newColumn} onChange={(e) => setNewColumn(e.target.value)} /><button type="submit" className={s.b} disabled={!newColumn.trim()}><Plus aria-hidden="true" />{w("col_add")}</button></form>}
                </fieldset>
              )}
              {own && <label className={s.f}>{w("watermark")}<input value={options.watermark ?? ""} maxLength={40} onChange={(e) => set({ watermark: e.target.value })} /></label>}
            </>
          ) : !own ? (
            <>
              <p className={s.note}>{w("sample_note")}</p>
              <button type="button" className={`${s.b} ${s.main}`} onClick={() => setOwn(blankDocument(kindId, options.lang, company))}>{w("write_own")}</button>
            </>
          ) : (
            <>
              <label className={s.f}>{w("title")}<input value={own.title ?? ""} onChange={(e) => edit({ title: e.target.value })} /></label>
              <div className={s.two}>
                <label className={s.f}>{w("number")}<input value={own.number ?? ""} onChange={(e) => edit({ number: e.target.value })} /></label>
                <label className={s.f}>{w("date")}<input value={own.date ?? ""} onChange={(e) => edit({ date: e.target.value })} /></label>
              </div>
              {own.parties?.map((p, i) => <label key={i} className={s.f}>{p.role}<textarea rows={3} value={p.lines.join("\n")} onChange={(e) => edit({ parties: at(own.parties, i, { ...p, lines: e.target.value.split("\n") }) })} /></label>)}
              {own.fields?.map((f, i) => <label key={i} className={s.f}>{f.label}<input value={f.value} onChange={(e) => edit({ fields: at(own.fields, i, { ...f, value: e.target.value }) })} /></label>)}
              {(kind.family === "letter" || kind.family === "certificate") && <label className={s.f}>{w("text")}<textarea rows={12} value={(own.paragraphs ?? []).join("\n\n")} onChange={(e) => edit({ paragraphs: e.target.value.split("\n\n") })} /></label>}
              {own.amount !== null && own.amount !== undefined && <><label className={s.f}>{w("amount")}<input value={own.amount} onChange={(e) => edit({ amount: e.target.value })} /></label><label className={s.f}>{w("amount_words")}<input value={own.amountWords ?? ""} onChange={(e) => edit({ amountWords: e.target.value })} /></label></>}
              {!!own.columns?.length && (
                <div className={s.f}>{w("rows")}
                  <div className={s.grid}><table><thead><tr>{written.map((c) => <th key={c.key} scope="col">{c.label}</th>)}<th /></tr></thead>
                    <tbody>{own.rows?.map((r, i) => <tr key={i}>{written.map((c) => <td key={c.key}><input className={s.cell} aria-label={`${c.label} ${i + 1}`} value={r[c.key] ?? ""} onChange={(e) => edit({ rows: at(own.rows, i, { ...r, [c.key]: e.target.value }) })} /></td>)}
                      <td><button type="button" className={s.ib} aria-label={`${w("remove_row")} ${i + 1}`} onClick={() => edit({ rows: own.rows?.filter((_, n) => n !== i) })}><Trash2 aria-hidden="true" /></button></td></tr>)}</tbody></table></div>
                  <button type="button" className={s.b} onClick={() => edit({ rows: [...(own.rows ?? []), Object.fromEntries(own.columns!.map((c) => [c.key, c.key === "sn" ? String((own.rows?.length ?? 0) + 1) : ""]))] })}><Plus aria-hidden="true" />{w("add_row")}</button>
                </div>
              )}
              {own.totals?.map((t, i) => <label key={i} className={s.f}>{t.label}<input value={t.value} onChange={(e) => edit({ totals: at(own.totals, i, { ...t, value: e.target.value }) })} /></label>)}
              {!!(own.totals?.length || own.columns?.length) && <p className={s.quiet}>{w("no_math")}</p>}
              {kind.family === "trade" && <label className={s.f}>{w("terms")}<textarea rows={4} value={(own.terms ?? []).join("\n")} onChange={(e) => edit({ terms: e.target.value ? e.target.value.split("\n") : [] })} /></label>}
              <button type="button" className={s.b} onClick={() => setOwn(null)}>{w("show_sample")}</button>
            </>
          )}
        </div>
        <section className={s.stage} aria-label={w("preview")} data-testid="studio-preview"
          style={full ? { position: "fixed", inset: 0, zIndex: 80, overflow: "auto", background: "#cbd5e1", padding: 16 } : undefined}>
          <div className={s.bar}><h2>{w("preview")}</h2><span dir="ltr">{Math.round(size.w * 10) / 10} × {size.roll ? "∞" : Math.round(size.h * 10) / 10} mm</span><span>{w("pages")}: {report.pages}</span>
            <span className={s.seg} style={{ marginInlineStart: "auto" }}>
              <button type="button" className={s.b} onClick={() => setZoom(1)} aria-pressed={zoom === 1}>{w("zoom_fit")}</button>
              <button type="button" className={s.b} aria-label={w("zoom_out")} disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}><Minus aria-hidden="true" /></button>
              <span dir="ltr" style={{ alignSelf: "center", minWidth: 44, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
              <button type="button" className={s.b} aria-label={w("zoom_in")} disabled={zoom >= 2} onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.25) * 100) / 100))}><ZoomIn aria-hidden="true" /></button>
              <button type="button" className={s.b} onClick={() => setFull((v) => !v)}>{full ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}{full ? w("exit_full") : w("full_screen")}</button>
            </span>
          </div>
          {report.overflow && <p className={s.warn}>{w("overflow")}</p>}
          <PrintPreview ref={preview} html={html} sheetWidthMm={size.w} sheetHeightMm={size.roll ? 297 : size.h} zoom={zoom} label={w("preview")} onReport={setReport} />
        </section>
      </div>
      {/* owner 25-Dec-2026: no sample bills on this page; every invoice design is seen on a real bill (Invoice Template above) */}
    </div>
  );
}
