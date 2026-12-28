"use client";

/**
 * Lot × Warehouse — the lot DOCUMENT (owner 27-Dec-2026, round 3): clicking a lot opens it full screen like an invoice / PDF template
 * (A4 page look). The page is the SAME HTML that Print A4 / PDF sends to the universal print preview (printStore), built by
 * lib/stock-journal/lot-print.ts, so what the user sees is what prints. A thin bar on top: lot, focus (whole lot / sales / one place),
 * Print A4 / PDF, Close (Esc closes too). Full screen on mobile. READ-ONLY.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import type { Lot, Place } from "@/lib/stock-journal/lot-reports";
import { lotRefs } from "@/lib/stock-journal/lot-cell-detail";
import { buildLotDocumentHtml, LOT_SCREEN_ZOOM, type LotDocFocus } from "@/lib/stock-journal/lot-print";

const focusValue = (f: LotDocFocus) => (f.kind === "place" ? `place:${f.placeKey}` : f.kind);
const parseFocus = (v: string): LotDocFocus => (v.startsWith("place:") ? { kind: "place", placeKey: v.slice(6) } : v === "sales" ? { kind: "sales" } : { kind: "lot" });

export function LotWarehousePanel({ s, lot, focus, pname, unit, scope, onFocus, onClose }: {
  s: ErpScreen;
  lot: Lot;
  focus: LotDocFocus;
  pname: (p: Place | null | undefined) => string;
  unit: (u: string) => string;
  scope: string;
  onFocus: (f: LotDocFocus) => void;
  onClose: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !printStore.getState().isOpen) onClose(); };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const html = useMemo(() => buildLotDocumentHtml({
    t: s.t, lang: s.lang, dir: s.dir, lot, focus, placeName: pname, unit: unit(lot.unit), scope,
    printedAt: new Date().toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lot, focus, s.lang, s.dir, scope]);
  const title = `${s.t("doc_title", "Lot document")} ${lotRefs(lot).join(" · ")}`;

  // "Sales" focus: scroll the document to the sales section
  const onFrameLoad = () => {
    if (focus.kind !== "sales") return;
    frameRef.current?.contentDocument?.getElementById("sales")?.scrollIntoView({ block: "start" });
  };

  const places = [...lot.places.values()].filter((x) => x.qty > 0).map((x) => x.place);
  const body = (
    <div className="fixed inset-0 z-[200] flex flex-col bg-slate-300 print:hidden" data-testid="lwh-panel" role="dialog" aria-modal="true" aria-label={title} dir={s.dir}>
      <div className="flex flex-wrap items-center gap-2 bg-[linear-gradient(90deg,#312e81,#1d4ed8)] px-3 py-2 text-white">
        <h2 className="m-0 text-[14px] font-extrabold">{s.t("doc_title", "Lot document")}</h2>
        <b className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[13px] text-blue-800" dir="ltr">{lotRefs(lot).join(" · ")}</b>
        <span className="text-[12px] font-bold opacity-90">{lot.goods || "—"}</span>
        <select aria-label={s.t("doc_show", "Show")} data-testid="lwh-doc-focus" value={focusValue(focus)} onChange={(e) => onFocus(parseFocus(e.target.value))}
          className="h-8 rounded-lg border-0 bg-white px-2 text-xs font-bold text-slate-900">
          <option value="lot">{s.t("p_all_places", "Show the whole lot")}</option>
          <option value="sales">{s.t("p_how_sold", "How it was sold")}</option>
          {places.map((p) => <option key={p.key} value={`place:${p.key}`}>{s.t("p_focus", "Place")}: {pname(p)}</option>)}
        </select>
        <span className="flex-1" />
        <button type="button" data-testid="lwh-doc-print" onClick={() => printStore.openPrint(html, title, { lang: s.lang, templateKey: "inventory:lot-document" })}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/30 bg-white/15 px-3 text-[12px] font-bold hover:bg-white/25">
          <Printer className="h-4 w-4" aria-hidden="true" />{s.t("doc_print", "Print A4 / PDF")}
        </button>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={s.t("close", "Close")}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-[12px] font-bold text-red-700 hover:bg-white/90">
          <X className="h-4 w-4" aria-hidden="true" />{s.t("close", "Close")}
        </button>
      </div>
      <iframe ref={frameRef} title={title} srcDoc={withGroupSeal(html.replace("</head>", `${LOT_SCREEN_ZOOM}</head>`))} onLoad={onFrameLoad} data-testid="lwh-doc-frame" className="w-full flex-1 border-0 bg-slate-300" />
    </div>
  );
  return typeof document === "undefined" ? body : createPortal(body, document.body);
}
