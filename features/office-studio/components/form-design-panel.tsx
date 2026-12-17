"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";
import { PAGE_COLOURS, PRINT_DESIGNS, findDesign } from "@/lib/print-templates/designs";
import { CUSTOM_PAPER } from "@/lib/print-templates/paper";
import { ALL_FORMS, FORM_PAPERS, MAX_ADDED_COLUMNS, pageColourOf, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, PRINT_PARTS, type FormDesign } from "@/lib/print-templates/form-design";
import type { PrintOrientation } from "@/lib/print-templates/types";
import { sameHeading, printName } from "@/lib/i18n/print-documents";
import { useStudioWords } from "../use-studio";
import type { useFormDesign } from "../use-form-design";
import { DesignSketch } from "./design-sketch";

const field = "flex min-w-0 flex-col gap-1 text-sm font-semibold text-slate-200";
const input = "min-h-11 w-full rounded border border-slate-600 bg-slate-800 px-2 text-base font-normal text-slate-100";
const button = "inline-flex min-h-11 items-center justify-center rounded border border-slate-600 bg-slate-800 px-3 text-sm font-semibold text-slate-100 hover:border-blue-400 disabled:opacity-50 aria-pressed:border-blue-400 aria-pressed:bg-blue-600 aria-pressed:text-white";

type Props = { form: ReturnType<typeof useFormDesign>; formKey: string; orientation: PrintOrientation; onOrientation: (o: PrintOrientation) => void; onClose: () => void; /** false: this document's pages are fixed by rule */ canDesign: boolean; /** table headings found in the document */ headings?: string[]; /** false: the document has no look of its own */ hasOriginal?: boolean; /** the document is made of parts that can be left out */ canHideParts?: boolean; /** sections of the document itself, above the design */ before?: ReactNode; children?: ReactNode };

const PANEL_KEY = "erp-print-panel";
/** Whether the side panel is open: as the user left it last; at first open on a wide screen and closed on a phone. */
export function useSidePanel(active: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!active) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(PANEL_KEY); } catch { /* the first-time rule is used */ }
    const wide = window.innerWidth >= 1024;
    setOpen(wide && saved !== "closed");
  }, [active]);
  const choose = useCallback((next: boolean) => { setOpen(next); try { if (window.innerWidth >= 1024) localStorage.setItem(PANEL_KEY, next ? "open" : "closed"); } catch { /* only for this time */ } }, []);
  return [open, choose];
}

/** One heading of the side panel that opens and closes. */
export function PanelSection({ title, open = false, note, children, testId }: { title: string; open?: boolean; note?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <details open={open} data-testid={testId} className="group rounded-lg border border-slate-700 bg-slate-800/60">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-bold text-white [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>{note ? <bdi className="max-w-[45%] truncate text-xs font-semibold text-blue-300">{note}</bdi> : null}<ChevronDown className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-slate-700 p-3">{children}</div>
    </details>
  );
}

/** The designs as small drawings, dark on the print preview and light on a normal screen. */
export function DesignPicker({ form, hasOriginal = true, light = false }: { form: Pick<ReturnType<typeof useFormDesign>, "design" | "change">; hasOriginal?: boolean; light?: boolean }) {
  const { lang, w } = useStudioWords();
  const now = !hasOriginal && form.design.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : form.design.design;
  return (
    <div role="group" aria-label={w("design")} className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
      {[...(hasOriginal ? [null] : []), ...PRINT_DESIGNS].map((d) => (
        <button key={d?.id ?? ORIGINAL_DESIGN} type="button" aria-pressed={now === (d?.id ?? ORIGINAL_DESIGN)} onClick={() => form.change({ design: d?.id ?? ORIGINAL_DESIGN, accent: undefined, pageColour: undefined })}
          className={`flex flex-col items-center gap-1 rounded border p-2 text-xs hover:border-blue-400 aria-pressed:border-blue-400 aria-pressed:ring-2 aria-pressed:ring-blue-500 [&_svg]:h-[60px] [&_svg]:w-[45px] [&_svg]:bg-white ${light ? "border-border bg-card text-foreground" : "border-slate-600 bg-slate-800 text-slate-100"}`}>
          {d ? <DesignSketch design={d} /> : <svg viewBox="0 0 54 72" aria-hidden="true">{[10, 16, 28, 35, 42, 49, 56].map((y) => <rect key={y} x="9" y={y} width={y === 10 ? 20 : 36} height="1.4" fill="#9ca3af" />)}</svg>}
          {d ? printName("d", d.id, lang) : w("original")}
        </button>
      ))}
    </div>
  );
}

/** The colour of the sheet itself. */
export function PageColourPicker({ form, light = false }: { form: Pick<ReturnType<typeof useFormDesign>, "design" | "change">; light?: boolean }) {
  const { w } = useStudioWords();
  const now = pageColourOf(form.design) || PAGE_COLOURS[0];
  return (
    <div role="group" aria-label={w("page_colour")} className="flex flex-col gap-1">
      <span className={`text-sm font-semibold ${light ? "text-foreground" : "text-slate-200"}`}>{w("page_colour")}</span>
      <div className="flex flex-wrap gap-2">
        {PAGE_COLOURS.map((c, i) => <button key={c} type="button" aria-label={`${w("page_colour")} ${i + 1}`} aria-pressed={now === c} onClick={() => form.change({ pageColour: c })} style={{ backgroundColor: c }} className="h-9 w-9 rounded border border-slate-400 aria-pressed:ring-2 aria-pressed:ring-blue-500 aria-pressed:ring-offset-1" />)}
      </div>
    </div>
  );
}

/** Which table columns are printed, and empty columns of the user's own. */
function ColumnChoice({ headings, design, onChange }: { headings: string[]; design: FormDesign; onChange: (patch: Partial<FormDesign>) => void }) {
  const { w } = useStudioWords();
  const [title, setTitle] = useState("");
  const hidden = design.hideColumns ?? [], added = design.addColumns ?? [];
  if (!headings.length) return null;
  const isOff = (h: string) => hidden.some((x) => sameHeading(x, h));
  const toggle = (h: string) => onChange({ hideColumns: isOff(h) ? hidden.filter((x) => !sameHeading(x, h)) : [...hidden, h] });
  const add = () => { const t = title.trim(); if (t && !added.includes(t)) onChange({ addColumns: [...added, t] }); setTitle(""); };
  return (
    <fieldset className="flex flex-col gap-1 border-0 p-0">
      <legend className="sr-only">{w("columns")}</legend>
      {headings.map((h) => <label key={h} className="flex min-h-9 items-center gap-2 text-sm text-slate-100"><input type="checkbox" className="h-5 w-5 shrink-0 accent-blue-500" checked={!isOff(h)} onChange={() => toggle(h)} /><bdi>{h}</bdi></label>)}
      {added.map((h) => (
        <div key={h} className="flex min-h-11 items-center justify-between gap-2 rounded bg-slate-800 ps-3 text-sm text-slate-100"><bdi>{h}</bdi>
          <button type="button" aria-label={`${w("col_remove")} ${h}`} onClick={() => onChange({ addColumns: added.filter((x) => x !== h) })} className="grid h-11 w-11 place-items-center text-slate-300 hover:text-white"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      ))}
      {added.length < MAX_ADDED_COLUMNS && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className={input} aria-label={w("col_new")} placeholder={w("col_new")} maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
          <button type="submit" disabled={!title.trim()} className={`${button} shrink-0`}>{w("col_add")}</button>
        </form>
      )}
      <p className="text-xs leading-relaxed text-slate-300">{w("col_note")}</p>
    </fieldset>
  );
}

/** Design, paper and direction of one ERP form, inside the print preview. */
export function FormDesignPanel({ form, formKey, orientation, onOrientation, onClose, canDesign, headings = [], hasOriginal = true, canHideParts = false, before, children }: Props) {
  const { dir, lang, w } = useStudioWords();
  const { design, change } = form;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const own = !hasOriginal || design.design !== ORIGINAL_DESIGN;
  const run = async (work: () => void | Promise<void>, done: string, failed: string) => {
    setBusy(true); setMessage("");
    try { await work(); setMessage(done); } catch { setMessage(failed); } finally { setBusy(false); }
  };

  return (
    <aside dir={dir} aria-label={w("settings")} className="flex max-h-[48vh] w-full shrink-0 flex-col gap-2.5 overflow-y-auto border-slate-700 bg-[#0f172a] p-3 text-start max-md:order-first max-md:border-b md:order-last md:max-h-none md:w-[340px] md:border-s rtl:md:order-first rtl:md:border-e rtl:md:border-s-0" data-testid="print-side-panel">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">{w("settings")}</h2>
        <button type="button" onClick={onClose} aria-label={w("close")} className="grid h-11 w-11 place-items-center rounded text-slate-300 hover:bg-slate-700"><X className="h-5 w-5" aria-hidden="true" /></button>
      </div>
      {before}
      {!canDesign ? <p className="text-sm text-slate-300">{w("fixed_form")}</p> : (
        <>
          <PanelSection title={w("design")} open={!before} note={!own ? w("original") : printName("d", design.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : design.design, lang)} testId="sec-design"><DesignPicker form={form} hasOriginal={hasOriginal} /></PanelSection>
          <PanelSection title={w("sec_paper")} note={FORM_PAPERS.find((p) => p.id === design.paper)?.name ?? w("custom")} testId="sec-paper">
          <div role="group" aria-label={w("direction")} className="grid grid-cols-2 gap-2">
            {(["portrait", "landscape"] as const).map((o) => <button key={o} type="button" className={button} aria-pressed={orientation === o} onClick={() => onOrientation(o)}>{w(o)}</button>)}
          </div>
          <label className={field}>{w("paper")}
            <select className={input} value={design.paper} onChange={(e) => change({ paper: e.target.value, ...(e.target.value === CUSTOM_PAPER ? { customWidthMm: design.customWidthMm ?? 210, customHeightMm: design.customHeightMm ?? 297 } : {}) })}>
              {FORM_PAPERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value={CUSTOM_PAPER}>{w("custom")}</option>
            </select>
          </label>
          {design.paper === CUSTOM_PAPER && (
            <div className="grid grid-cols-2 gap-2">
              {([["customWidthMm", "width_mm"], ["customHeightMm", "height_mm"]] as const).map(([key, word]) => (
                <label key={key} className={field}>{w(word)}<input className={input} type="number" inputMode="decimal" min={90} max={1200} defaultValue={design[key]} onBlur={(e) => { const n = Math.min(1200, Math.max(90, Number(e.target.value) || 210)); e.target.value = String(n); change({ [key]: n }); }} /></label>
              ))}
            </div>
          )}
          <label className={field}><span>{w("margin")}: <bdi>{design.marginMm}</bdi></span><input className="min-h-8 w-full" type="range" min={3} max={30} value={design.marginMm} onChange={(e) => change({ marginMm: Number(e.target.value) })} /></label>
          </PanelSection>
          <PanelSection title={w("sec_look")} testId="sec-look">
          {own && <label className={field}>{w("colour")}<input className={`${input} p-1`} type="color" value={design.accent ?? findDesign(design.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : design.design).accent} onChange={(e) => change({ accent: e.target.value })} /></label>}
          <PageColourPicker form={form} />
          <label className={field}><span>{w("text_size")}: <bdi>{design.textSize}%</bdi></span><input className="min-h-8 w-full" type="range" min={70} max={140} step={5} value={design.textSize} onChange={(e) => change({ textSize: Number(e.target.value) })} /></label>
          <label className={field}>{w("watermark")}<input className={input} maxLength={40} defaultValue={design.watermark ?? ""} onBlur={(e) => change({ watermark: e.target.value.trim() || undefined })} /></label>
          </PanelSection>
          {headings.length > 0 && <PanelSection title={w("columns")} testId="sec-columns" note={design.hideColumns?.length ? `${headings.filter((h) => !design.hideColumns!.some((x) => sameHeading(x, h))).length} / ${headings.length}` : undefined}><ColumnChoice headings={headings} design={design} onChange={change} /></PanelSection>}
          {canHideParts && (
            <PanelSection title={w("parts")} testId="sec-parts" note={design.hideParts?.length ? `${PRINT_PARTS.length - design.hideParts.length} / ${PRINT_PARTS.length}` : undefined}>
              <div className="flex flex-col">
                {PRINT_PARTS.map((p) => { const off = design.hideParts ?? []; return <label key={p} className="flex min-h-9 items-center gap-2 text-sm text-slate-100"><input type="checkbox" data-testid={`part-${p}`} className="h-5 w-5 shrink-0 accent-blue-500" checked={!off.includes(p)} onChange={() => change({ hideParts: off.includes(p) ? off.filter((x) => x !== p) : [...off, p] })} />{w(`part_${p}`)}</label>; })}
              </div>
              <p className="text-xs leading-relaxed text-slate-300">{w("parts_note")}</p>
            </PanelSection>
          )}
        </>
      )}
      {children}
      {canDesign && (
        <div className="flex flex-col gap-2 border-t border-slate-700 pt-3">
          <button type="button" disabled={busy} className={`${button} !border-blue-500 !bg-blue-600 !text-white`} onClick={() => run(form.keep, w("saved"), w("save_failed"))}>{w("keep_form")}</button>
          {form.canShare && <button type="button" disabled={busy} className={button} onClick={() => run(() => form.share(formKey), w("shared"), w("share_failed"))}>{w("share_form")}</button>}
          {form.canShare && <button type="button" disabled={busy} className={button} onClick={() => run(() => form.share(ALL_FORMS), w("shared"), w("share_failed"))}>{w("share_all")}</button>}
          {form.isKept && <button type="button" disabled={busy} className={button} onClick={() => run(form.forget, w("saved"), w("save_failed"))}>{w("forget_form")}</button>}
        </div>
      )}
      <p role="status" aria-live="polite" className="text-sm text-emerald-300" hidden={!message}>{message}</p>
    </aside>
  );
}
