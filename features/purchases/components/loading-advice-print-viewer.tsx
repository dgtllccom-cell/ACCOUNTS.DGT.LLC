"use client";

import { withPaperFonts } from "@/lib/print-templates/paper-fonts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { fetchBranding, brandingName, type Branding } from "@/lib/branding/client";
import { printStore } from "@/lib/store/print-store";
import { buildLoadingPrint, type LoadingPrintInput } from "@/lib/reports/loading-advice-prints";

export type LoadingPrintRequest = Omit<LoadingPrintInput, "company" | "lang" | "dir" | "say"> & { countryId?: string | null; branchLine: string };

/**
 * Logo: the branding logo, else our own seal (public/damaan-logo.png) — never another company's logo.
 * The Loading advice / Container loading slip viewer: the A4 sheet drawn at its real size and scaled to the window, Print and Close —
 * the same approach as the bill payment print viewer (company header from /api/erp/branding, printStore for the printer).
 */
export function LoadingAdvicePrintViewer({ lang, dir, say, request, onClose, documents }: {
  lang: string; dir: "rtl" | "ltr"; say: LoadingPrintInput["say"]; request: LoadingPrintRequest; onClose: () => void;
  /** Owner 26-Dec-2026: the other loading documents (invoice, packing list, B/L, truck receipt, bilty…) are chosen here, inside the print template */
  documents?: React.ReactNode;
}) {
  const [brand, setBrand] = useState<Branding | null>(null);
  useEffect(() => { let live = true; fetchBranding(request.countryId ?? null).then((b) => { if (live) setBrand(b); }).catch(() => {}); return () => { live = false; }; }, [request.countryId]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const html = useMemo(() => {
    const contact = [brand?.address, brand?.taxNumber ? `${say("p_trn", "TRN")} ${brand.taxNumber}` : "", brand?.phone, brand?.email].filter(Boolean).join(" · ");
    const { countryId: _c, branchLine, ...rest } = request;
    return buildLoadingPrint({ ...rest, lang, dir, say, company: { name: brandingName(brand, lang) || brand?.legalName || "—", logoUrl: brand?.logoUrl || `${window.location.origin}/damaan-logo.png`, branchLine, contact } });
  }, [brand, lang, dir, say, request]);
  const title = `${request.kind === "container" ? say("p_container_slip", "Container loading slip") : say("p_loading_advice", "Loading advice")} · ${request.serial}`;

  const natural = 794;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(natural);
  const [height, setHeight] = useState(1123);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.min(1, width / natural);
  const button = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-extrabold text-slate-900 hover:bg-slate-50";
  if (typeof document === "undefined") return null;
  return createPortal(
    <div dir={dir} className="fixed inset-0 z-[9500] overflow-auto bg-slate-700 px-3 py-4 sm:py-6" data-testid="pd-print-viewer">
      <div className="mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center gap-2">
        <b className="me-auto break-words text-base text-white">{title}</b>
        <button type="button" onClick={onClose} className={button}><X className="h-4 w-4" />{say("p_close", "Close")}</button>
        <button type="button" data-testid="pd-print-go" onClick={() => printStore.openPrint(html, title, { lang })}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-extrabold text-white hover:bg-blue-800"><Printer className="h-4 w-4" />{say("p_print", "Print")}</button>
      </div>
      {documents ? (
        <div className="mx-auto mb-3 max-w-[210mm] rounded-xl bg-white p-2 [&_[data-testid=loading-documents-menu]]:flex [&_[data-testid=loading-documents-menu]]:flex-wrap [&_[data-testid=loading-documents-menu]]:items-center [&_[data-testid=loading-documents-menu]]:gap-1 [&_button]:w-auto [&_button]:rounded-lg [&_button]:border [&_button]:border-slate-300" data-testid="pd-print-documents">
          {documents}
        </div>
      ) : null}
      <div ref={box} className="mx-auto w-full" style={{ maxWidth: natural }}>
        <div style={{ height: height * scale, overflow: "hidden" }}>
          <iframe title={title} srcDoc={withPaperFonts(html)} style={{ width: natural, height, border: 0, background: "#fff", transform: `scale(${scale})`, transformOrigin: dir === "rtl" ? "top right" : "top left" }}
            onLoad={(event) => { const doc = event.currentTarget.contentDocument; if (doc) setHeight(Math.max(1123, doc.documentElement.scrollHeight)); }} />
        </div>
      </div>
    </div>, document.body);
}
