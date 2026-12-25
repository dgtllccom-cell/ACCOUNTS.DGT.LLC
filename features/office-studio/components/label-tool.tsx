"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Printer, Barcode } from "lucide-react";
import { BARCODE_TYPES, checkBarcode, drawBarcode, type BarcodeCheck, type BarcodeTypeId } from "@/lib/barcodes/barcode-types";
import { PAPERS, sheetSize } from "@/lib/print-templates/paper";
import { defaultOptions, renderLabelDocuments } from "@/lib/print-templates/render";
import type { PaginateReport } from "@/lib/print-templates/paginate";
import type { PrintDocument, PrintOptions } from "@/lib/print-templates/types";
import { useCompany, useStudioWords } from "../use-studio";
import { translateHeader } from "@/lib/i18n/table-headers";
import { CompanyForm } from "./company-form";
import { PrintPreview, type PrintPreviewHandle } from "./print-preview";
import s from "../office-studio.module.css";

import { DemoTopBar, demoWhiteBtn } from "@/components/design/demo-kit";
const MAX_LABELS = 500;

export function LabelTool({ useBranch = true, canPrint = true }: { useBranch?: boolean; canPrint?: boolean }) {
  const { lang, dir, w } = useStudioWords();
  const mine = useCompany(lang, useBranch);
  const { company } = mine;
  const [type, setType] = useState<BarcodeTypeId>("code128");
  const [value, setValue] = useState("LOT001");
  const [goods, setGoods] = useState("");
  const [lot, setLot] = useState("");
  const [count, setCount] = useState(8);
  const [serial, setSerial] = useState(true);
  const [options, setOptions] = useState<PrintOptions>(() => ({ ...defaultOptions("product-label", lang), perSheet: 8 }));
  const [drawn, setDrawn] = useState<{ key: string; codes: Array<{ value: string; svg: string }> }>({ key: "", codes: [] });
  const [report, setReport] = useState<PaginateReport>({ pages: 1, overflow: false });
  const preview = useRef<PrintPreviewHandle>(null);
  const info = BARCODE_TYPES.find((t) => t.id === type)!;
  const canSerial = !info.retail;
  const total = Math.min(MAX_LABELS, Math.max(1, Math.floor(count) || 1));
  const values = useMemo(() => {
    const base = value.trim();
    if (!base) return [];
    return canSerial && serial && total > 1 ? Array.from({ length: total }, (_, i) => `${base}-${String(i + 1).padStart(String(total).length > 2 ? String(total).length : 2, "0")}`) : [base];
  }, [value, total, serial, canSerial]);
  const check: BarcodeCheck = values.length ? values.map((v) => checkBarcode(type, v)).find((c) => !c.ok) ?? checkBarcode(type, values[0]) : { ok: false, problem: "empty" };
  const key = `${type}|${values.join("|")}`;
  const ready = check.ok;

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const timer = setTimeout(() => {
      Promise.all(values.map(async (v) => ({ value: v, svg: await drawBarcode(type, v) })))
        .then((codes) => { if (live) setDrawn({ key, codes }); })
        .catch(() => { if (live) setDrawn({ key, codes: [] }); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [key, ready, type, values]);

  const docs = useMemo<PrintDocument[]>(() => {
    if (!ready || drawn.key !== key || !drawn.codes.length) return [];
    return Array.from({ length: total }, (_, i) => {
      const code = drawn.codes[i % drawn.codes.length];
      return { kind: "product-label", company, fields: [{ label: w("goods"), value: goods || " " }, ...(lot ? [{ label: w("lot"), value: lot }] : [])], barcodeSvg: code.svg, barcodeText: ["ean13", "ean8", "upca", "upce"].includes(type) ? "" : code.value };
    });
  }, [ready, drawn, key, total, company, goods, lot, type, w]);
  const html = useMemo(() => (docs.length ? renderLabelDocuments(docs, { ...options, lang }) : ""), [docs, options, lang]);
  const size = sheetSize(options);
  const set = (patch: Partial<PrintOptions>) => setOptions((o) => ({ ...o, ...patch }));
  const problem = check.ok ? "" : `${w(`b_${check.problem}`).replace("{n}", String(check.digits ?? ""))}${check.expected ? ` ${w("b_expected").replace("{d}", check.expected)}` : ""}`;

  return (
    <div className={s.root} dir={dir}>
      <DemoTopBar icon={<Barcode />} title={w("labels")}>{canPrint && <button type="button" className={demoWhiteBtn} disabled={!html} onClick={() => preview.current?.print()}><Printer aria-hidden="true" />{w("print")}</button>}</DemoTopBar>
      <div className={s.work}>
        <div className={s.panel}>
          <label className={s.f}>{w("code_type")}<select value={type} onChange={(e) => setType(e.target.value as BarcodeTypeId)}>{BARCODE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className={s.f}>{w("code_value")}<input dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!check.ok} aria-describedby="code-help" /></label>
          <p id="code-help" className={check.ok ? s.note : s.warn} role="status">{check.ok ? w(info.retail ? "retail_note" : "internal_note") : problem}</p>
          <label className={s.f}>{w("goods")}<input value={goods} onChange={(e) => setGoods(e.target.value)} /></label>
          <label className={s.f}>{w("lot")}<input value={lot} onChange={(e) => setLot(e.target.value)} /></label>
          <div className={s.two}>
            <label className={s.f}>{w("how_many")}<input type="number" inputMode="numeric" min={1} max={MAX_LABELS} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
            <label className={s.f}>{w("per_sheet")}<select value={options.perSheet} onChange={(e) => set({ perSheet: Number(e.target.value) })}>{[1, 2, 4, 6, 8, 12, 24].map((n) => <option key={n}>{n}</option>)}</select></label>
          </div>
          {canSerial && <label className={s.ck}><input type="checkbox" checked={serial} onChange={(e) => setSerial(e.target.checked)} />{w("serial")}</label>}
          <label className={s.f}>{w("paper")}<select value={options.paper} onChange={(e) => { const label = PAPERS.find((p) => p.id === e.target.value)?.group === "label"; set({ paper: e.target.value, ...(label ? { perSheet: 1, showCutMarks: false, orientation: "landscape", marginMm: 2 } : {}) }); }}>{PAPERS.filter((p) => !p.roll && p.group !== "envelope" && p.group !== "card").map((p) => <option key={p.id} value={p.id}>{translateHeader(lang, p.name)}</option>)}</select></label>
          <div className={s.dirs} role="group" aria-label={w("direction")}>
            <button type="button" className={s.b} aria-pressed={options.orientation === "portrait"} onClick={() => set({ orientation: "portrait" })}><span className={s.up} />{w("portrait")}</button>
            <button type="button" className={s.b} aria-pressed={options.orientation === "landscape"} onClick={() => set({ orientation: "landscape" })}><span className={s.wide} />{w("landscape")}</button>
          </div>
          <div className={s.checks}>{([["showHeader", "s_header"], ["showLogo", "s_logo"], ["showCutMarks", "s_cut"]] as const).map(([k, word]) => <label key={k} className={s.ck}><input type="checkbox" checked={!!options[k]} onChange={(e) => set({ [k]: e.target.checked })} />{w(word)}</label>)}</div>
          <details><summary style={{ minHeight: 44, cursor: "pointer", fontWeight: 600 }}>{w("company")}</summary><div className={s.panel} style={{ border: 0, padding: "8px 0" }}><CompanyForm value={company} isOwn={mine.isOwn} stored={mine.stored} onChange={mine.save} /></div></details>
        </div>
        <section className={s.stage} aria-label={w("preview")}>
          <div className={s.bar}><h2>{w("preview")}</h2><span>{w("pages")}: {html ? report.pages : 0}</span></div>
          {report.overflow && html && <p className={s.warn}>{w("overflow")}</p>}
          {html ? <PrintPreview ref={preview} html={html} sheetWidthMm={size.w} label={w("preview")} onReport={setReport} /> : <p className={s.quiet}>{check.ok ? w("working") : problem}</p>}
        </section>
      </div>
    </div>
  );
}
