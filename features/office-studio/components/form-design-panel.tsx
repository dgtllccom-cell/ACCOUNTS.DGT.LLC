"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { PRINT_DESIGNS, findDesign } from "@/lib/print-templates/designs";
import { CUSTOM_PAPER } from "@/lib/print-templates/paper";
import { ALL_FORMS, FORM_PAPERS, ORIGINAL_DESIGN } from "@/lib/print-templates/form-design";
import type { PrintOrientation } from "@/lib/print-templates/types";
import { printName } from "@/lib/i18n/print-documents";
import { useStudioWords } from "../use-studio";
import type { useFormDesign } from "../use-form-design";
import { DesignSketch } from "./design-sketch";

const field = "flex min-w-0 flex-col gap-1 text-sm font-semibold text-slate-200";
const input = "min-h-11 w-full rounded border border-slate-600 bg-slate-800 px-2 text-base font-normal text-slate-100";
const button = "inline-flex min-h-11 items-center justify-center rounded border border-slate-600 bg-slate-800 px-3 text-sm font-semibold text-slate-100 hover:border-blue-400 disabled:opacity-50 aria-pressed:border-blue-400 aria-pressed:bg-blue-600 aria-pressed:text-white";

type Props = { form: ReturnType<typeof useFormDesign>; formKey: string; orientation: PrintOrientation; onOrientation: (o: PrintOrientation) => void; onClose: () => void; /** false: this document's pages are fixed by rule */ canDesign: boolean; children?: ReactNode };

/** Design, paper and direction of one ERP form, inside the print preview. */
export function FormDesignPanel({ form, formKey, orientation, onOrientation, onClose, canDesign, children }: Props) {
  const { lang, dir, w } = useStudioWords();
  const { design, change } = form;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const own = design.design !== ORIGINAL_DESIGN;
  const run = async (work: () => void | Promise<void>, done: string, failed: string) => {
    setBusy(true); setMessage("");
    try { await work(); setMessage(done); } catch { setMessage(failed); } finally { setBusy(false); }
  };

  return (
    <aside dir={dir} aria-label={w("templates")} className="flex max-h-[48vh] w-full shrink-0 flex-col gap-4 overflow-y-auto border-slate-700 bg-[#0f172a] p-3 text-start max-md:border-b md:max-h-none md:order-last md:w-80 md:border-s">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">{w("templates")}</h2>
        <button type="button" onClick={onClose} aria-label={w("close")} className="grid h-11 w-11 place-items-center rounded text-slate-300 hover:bg-slate-700"><X className="h-5 w-5" aria-hidden="true" /></button>
      </div>
      {!canDesign ? <p className="text-sm text-slate-300">{w("fixed_form")}</p> : (
        <>
          <div role="group" aria-label={w("design")} className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
            {[null, ...PRINT_DESIGNS].map((d) => (
              <button key={d?.id ?? ORIGINAL_DESIGN} type="button" aria-pressed={design.design === (d?.id ?? ORIGINAL_DESIGN)} onClick={() => change({ design: d?.id ?? ORIGINAL_DESIGN, accent: undefined })}
                className="flex flex-col items-center gap-1 rounded border border-slate-600 bg-slate-800 p-2 text-xs text-slate-100 hover:border-blue-400 aria-pressed:border-blue-400 aria-pressed:ring-2 aria-pressed:ring-blue-500 [&_svg]:h-[60px] [&_svg]:w-[45px] [&_svg]:bg-white">
                {d ? <DesignSketch design={d} /> : <svg viewBox="0 0 54 72" aria-hidden="true">{[10, 16, 28, 35, 42, 49, 56].map((y) => <rect key={y} x="9" y={y} width={y === 10 ? 20 : 36} height="1.4" fill="#9ca3af" />)}</svg>}
                {d ? printName("d", d.id, lang) : w("original")}
              </button>
            ))}
          </div>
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
          {own && <label className={field}>{w("colour")}<input className={`${input} p-1`} type="color" value={design.accent ?? findDesign(design.design).accent} onChange={(e) => change({ accent: e.target.value })} /></label>}
          <label className={field}><span>{w("text_size")}: <bdi>{design.textSize}%</bdi></span><input className="min-h-8 w-full" type="range" min={70} max={140} step={5} value={design.textSize} onChange={(e) => change({ textSize: Number(e.target.value) })} /></label>
          <label className={field}><span>{w("margin")}: <bdi>{design.marginMm}</bdi></span><input className="min-h-8 w-full" type="range" min={3} max={30} value={design.marginMm} onChange={(e) => change({ marginMm: Number(e.target.value) })} /></label>
          <label className={field}>{w("watermark")}<input className={input} maxLength={40} defaultValue={design.watermark ?? ""} onBlur={(e) => change({ watermark: e.target.value.trim() || undefined })} /></label>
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
