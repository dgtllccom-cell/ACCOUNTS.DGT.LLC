"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Printer, Save, Trash2 } from "lucide-react";
import { PRINT_CATEGORIES, PRINT_DOCUMENTS, documentTitle, findDocumentKind } from "@/lib/print-templates/documents";
import { PRINT_DESIGNS, type PrintDesign } from "@/lib/print-templates/designs";
import { CUSTOM_PAPER, PAPERS, sheetSize } from "@/lib/print-templates/paper";
import { defaultOptions, renderPrintDocument } from "@/lib/print-templates/render";
import { blankDocument, sampleDocument } from "@/lib/print-templates/samples";
import type { PaginateReport } from "@/lib/print-templates/paginate";
import type { PrintDocument, PrintLang, PrintOptions } from "@/lib/print-templates/types";
import { PRINT_LANGS, printName } from "@/lib/i18n/print-documents";
import { studioWord, type StudioWordKey } from "@/lib/i18n/office-studio";
import { qrCodeSvgMarkup } from "@/lib/qr/qr-core";
import { barcodeSvgMarkup } from "@/components/ui/barcode";
import { useCompany, useStudioWords } from "../use-studio";
import { CompanyForm } from "./company-form";
import { PrintPreview, type PrintPreviewHandle } from "./print-preview";
import s from "../office-studio.module.css";

const LANG_NAMES: Record<PrintLang, string> = { en: "English", ur: "اردو", ar: "العربية", fa: "فارسی", ps: "پښتو" };
const SHOW: ReadonlyArray<[keyof PrintOptions, StudioWordKey]> = [["showHeader", "s_header"], ["showLogo", "s_logo"], ["showStamp", "s_stamp"], ["showQr", "s_qr"], ["showSignatures", "s_sign"], ["showPageNumbers", "s_pages"], ["showCutMarks", "s_cut"]];
const storeKey = (kind: string) => `erp-print-template:${kind}`;

function savedOptions(kind: string, lang: PrintLang): PrintOptions {
  const base = defaultOptions(kind, lang);
  try {
    const raw = localStorage.getItem(storeKey(kind));
    const saved = raw ? (JSON.parse(raw) as Partial<PrintOptions>) : null;
    if (!saved || typeof saved !== "object") return base;
    // only keys we know, only with the type they should have
    const entries = Object.entries(base).map(([key, value]) => { const v = (saved as Record<string, unknown>)[key]; return [key, typeof v === typeof value ? v : value]; });
    return { ...(Object.fromEntries(entries) as unknown as PrintOptions), customWidthMm: Number(saved.customWidthMm) || undefined, customHeightMm: Number(saved.customHeightMm) || undefined, lang };
  } catch { return base; }
}

/** A small drawing of where a design puts its heading and lines. */
function DesignSketch({ design }: { design: PrintDesign }) {
  const gold = design.id === "black-gold";
  const a = gold ? "#211d1a" : design.accent;
  const centre = design.head === "center";
  return (
    <svg viewBox="0 0 54 72" aria-hidden="true">
      {design.head === "band" && <><rect width="54" height="17" fill={a} />{gold && <rect y="17" width="54" height="2" fill="#d9a441" />}</>}
      {design.head === "strip" && <rect width="4" height="72" fill={a} />}
      {design.head === "boxed" && <rect x="6" y="5" width="42" height="13" fill="none" stroke={a} />}
      {design.head === "split" && <rect x="7" y="17" width="40" height={design.id === "modern" ? 1.6 : 0.8} fill={a} />}
      {centre && <rect x="10" y="19" width="34" height=".8" fill={a} />}
      <rect x={centre ? 18 : 9} y="8" width="18" height="3.4" fill={design.head === "band" ? "#fff" : a} />
      <rect x={centre ? 14 : 9} y="13" width="26" height="1.4" fill={design.head === "band" ? "#fff" : "#9ca3af"} />
      <rect x="9" y="27" width="37" height="5" fill={["modern", "black-gold"].includes(design.id) ? a : "#e3e7eb"} />
      {Array.from({ length: design.id === "compact" ? 8 : 5 }, (_, i) => <rect key={i} x="9" y={(design.id === "compact" ? 35 : 37) + i * (design.id === "compact" ? 3.4 : 5)} width="37" height={design.head === "boxed" ? 1 : 0.7} fill="#9ca3af" />)}
      <rect x="31" y="64" width="15" height="2.4" fill={a} />
    </svg>
  );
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
  const set = useCallback((patch: Partial<PrintOptions>) => setOptions((o) => ({ ...o, ...patch })), []);

  const screenLang = useRef(lang);
  screenLang.current = lang;
  useEffect(() => { setOptions(savedOptions(kindId, screenLang.current)); if (!record) setOwn(null); setMessage(""); }, [kindId, record]);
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
  const many = kind.family === "label" || kind.family === "card";

  const save = () => {
    try { localStorage.setItem(storeKey(kindId), JSON.stringify({ ...options, watermark: undefined, lang: undefined })); setMessage(w("saved")); } catch { setMessage(w("save_failed")); }
  };
  const edit = (patch: Partial<PrintDocument>) => setOwn((d) => (d ? { ...d, ...patch } : d));
  const at = <T,>(list: T[] | undefined, i: number, value: T) => (list ?? []).map((x, n) => (n === i ? value : x));

  return (
    <div className={s.root} dir={dir}>
      <div className={s.bar}>
        <h1>{w("templates")}</h1>
        <div className={s.seg}>
          <button type="button" className={s.b} onClick={save}><Save aria-hidden="true" />{w("save_default")}</button>
          {canPrint && <button type="button" className={`${s.b} ${s.main}`} onClick={() => preview.current?.print()}><Printer aria-hidden="true" />{w("print")}</button>}
        </div>
      </div>
      <p className={s.quiet} role="status" aria-live="polite" hidden={!message}>{message}</p>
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
            {!record && <button type="button" role="tab" aria-selected={tab === "content"} className={s.b} onClick={() => setTab("content")}>{w("content")}</button>}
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
                  {PAPERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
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
                  <div className={s.grid}><table><thead><tr>{own.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}<th /></tr></thead>
                    <tbody>{own.rows?.map((r, i) => <tr key={i}>{own.columns!.map((c) => <td key={c.key}><input className={s.cell} aria-label={`${c.label} ${i + 1}`} value={r[c.key] ?? ""} onChange={(e) => edit({ rows: at(own.rows, i, { ...r, [c.key]: e.target.value }) })} /></td>)}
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
        <section className={s.stage} aria-label={w("preview")}>
          <div className={s.bar}><h2>{w("preview")}</h2><span dir="ltr">{Math.round(size.w * 10) / 10} × {size.roll ? "∞" : Math.round(size.h * 10) / 10} mm</span><span>{w("pages")}: {report.pages}</span></div>
          {report.overflow && <p className={s.warn}>{w("overflow")}</p>}
          <PrintPreview ref={preview} html={html} sheetWidthMm={size.w} label={w("preview")} onReport={setReport} />
        </section>
      </div>
    </div>
  );
}
