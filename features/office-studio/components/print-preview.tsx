"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { paginateSheets, type PaginateReport } from "@/lib/print-templates/paginate";
import s from "../office-studio.module.css";

export type PrintPreviewHandle = { print: () => void };
type Props = { html: string; sheetWidthMm: number; label: string; onReport?: (report: PaginateReport) => void };

/** Shows the real sheets and prints exactly those sheets. */
export const PrintPreview = forwardRef<PrintPreviewHandle, Props>(function PrintPreview({ html, sheetWidthMm, label, onReport }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [height, setHeight] = useState(0);
  const report = useRef(onReport);
  report.current = onReport;
  const width = sheetWidthMm * (96 / 25.4) + 16;
  const scale = room ? Math.min(sheetWidthMm < 120 ? 2 : 1.15, room / width) : 1;

  useImperativeHandle(ref, () => ({ print: () => { const w = frame.current?.contentWindow; w?.focus(); w?.print(); } }), []);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    setRoom(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const loaded = useCallback(async () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body || !doc.querySelector(".sh")) return;
    // wait for fonts and pictures, but never longer than three seconds
    const pictures = Array.from(doc.images).map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })));
    await Promise.race([Promise.all([doc.fonts?.ready, ...pictures]), new Promise((r) => setTimeout(r, 3000))]);
    if (frame.current?.contentDocument !== doc) return;
    const result = paginateSheets(doc);
    setHeight(doc.documentElement.scrollHeight + 8);
    report.current?.(result);
  }, []);

  return (
    <div ref={box} className={s.view} style={{ height: Math.max(200, height * scale) }} dir="ltr">
      <iframe
        ref={frame} title={label} srcDoc={html} sandbox="allow-same-origin allow-modals" onLoad={loaded}
        style={{ width, height: height || 1200, transform: `translateX(${Math.max(0, (room - width * scale) / 2)}px) scale(${scale})` }}
      />
    </div>
  );
});
