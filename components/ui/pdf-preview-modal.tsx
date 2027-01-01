"use client";

import { usePaperLink } from "@/lib/reports/use-paper-link";
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { DocumentEmailDialog, type EmailDocument } from "@/features/email/components/document-email-dialog";
import { documentShareMessage } from "@/lib/whatsapp/share-messages";
import type { OfficeKind } from "@/lib/reports/document-office-download";
import { renderPaginatedPdf } from "@/lib/reports/pdf-paginate";
import { translateHeader } from "@/lib/i18n/table-headers";
import React, { useEffect, useRef, useState, useMemo } from "react";
import { usePathname } from "next/navigation";
import { usePrintStore } from "@/lib/store/print-store";
import { Button } from "@/components/ui/button";
import { X, SlidersHorizontal, Printer, Download, Mail, Share2, Menu, FileText, LayoutList, ZoomIn, ZoomOut, Maximize, MoveHorizontal, FileSpreadsheet, MoreVertical } from "lucide-react";
import {
  PAGE_GAP_PX,
  PAGINATED_ATTR,
  downloadPaginatedSheetsPdf,
  unifyScreenAndPrintCss,
  paginateDocument,
  paginatedSheetCss,
  paperSizePx,
  waitForDocumentAssets,
  wantsPagination,
  wantsFixedA4Pages,
} from "@/lib/reports/print-paginate";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { localizeDocumentCurrencies } from "@/lib/i18n/currency-label";
import { applyFormDesign, canChangeDesign, markTitles, designMargin, formKeyOf, formNameOf, formSheetMm, isRedesigned, readParts } from "@/lib/print-templates/form-design";
import { PAPERS } from "@/lib/print-templates/paper";
import { applyColumns, columnHeadings } from "@/lib/print-templates/form-columns";
import { englishTitle, sameHeading } from "@/lib/i18n/print-documents";
import { studioWord } from "@/lib/i18n/office-studio";
import { useFormDesign } from "@/features/office-studio/use-form-design";
import { FormDesignPanel, PanelButtons, useSidePanel } from "@/features/office-studio/components/form-design-panel";
import { applyPrintTemplateStyle, isPrintTemplateStyle, type PrintTemplateStyle } from "@/lib/reports/print-template-style";
import { htmlWantsLandscape, injectSlimPrintCss } from "@/lib/reports/slim-print-css";

const DOC_LANGS: Array<{ code: string; label: string }> = [
  { code: "en", label: "English" }, { code: "ur", label: "اردو" }, { code: "ps", label: "پښتو" },
  { code: "fa", label: "فارسی" }, { code: "ar", label: "العربية" },
];

export function PdfPreviewModal() {
  const { isOpen, htmlContent: sourceHtml, title, rebuild, lang: docLang, documentKind, templateKey, defaultTemplate, formKey: givenKey, drawsDesign, message, start, sheet: ownSheet, closePrint, updateHtml } = usePrintStore();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);

  // The print store is a module singleton — its open state survives client-side
  // navigation. Close the preview whenever the route changes so a report preview
  // can never bleed on top of a different page (e.g. an interactive wizard).
  const pathname = usePathname();
  const templateStorageKey = `erp-print-style:${pathname}:${templateKey ?? "report"}`;
  const [printTemplate, setPrintTemplate] = useState<PrintTemplateStyle>("original");
  const usePrintTemplates = documentKind !== "invoice" && !wantsFixedA4Pages(sourceHtml);
  useEffect(() => {
    if (!isOpen) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(templateStorageKey); } catch { /* browser storage may be unavailable */ }
    setPrintTemplate(isPrintTemplateStyle(saved) ? saved : defaultTemplate ?? "original");
  }, [isOpen, templateStorageKey, defaultTemplate]);
  // a report reads in one language, its currencies included; an invoice keeps the ISO codes its parties and bank need
  const documentLang = /<html\b[^>]*\blang=["']?([a-z]{2})/i.exec(sourceHtml ?? "")?.[1] ?? docLang ?? lang;
  const reportHtml = useMemo(() => (documentKind === "invoice" ? sourceHtml : localizeDocumentCurrencies(sourceHtml, documentLang)), [sourceHtml, documentKind, documentLang]);
  // Every form keeps its own design (DGT Office Studio). Without one the document is shown exactly as the form made it.
  const formKey = useMemo(() => givenKey ?? formKeyOf({ pathname, title: englishTitle(formNameOf(title)), templateKey, documentKind }), [givenKey, pathname, title, templateKey, documentKind]);
  const form = useFormDesign(formKey, isOpen);
  const canDesign = useMemo(() => canChangeDesign(sourceHtml ?? ""), [sourceHtml]);
  const design = form.design;
  const redesigned = canDesign && (drawsDesign === true || isRedesigned(design));
  const [headings, setHeadings] = useState<string[]>([]);
  useEffect(() => { setHeadings([]); }, [isOpen, title]);
  const sidePanel = useSidePanel(isOpen);
  const { open: designOpen, setOpen: setDesignOpen } = sidePanel;
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [previewLang, setPreviewLang] = useState<string>(docLang || "en");
  const plainHtml = useMemo(() => {
    if (drawsDesign && rebuild) {
      try { return rebuild({ lang: previewLang, orientation, design }); } catch { return reportHtml; }
    }
    const styled = applyPrintTemplateStyle(reportHtml, usePrintTemplates && design.design === "original" ? printTemplate : "original");
    return canDesign ? applyFormDesign(styled, design) : styled;
  }, [reportHtml, usePrintTemplates, printTemplate, canDesign, design, drawsDesign, rebuild, previewLang, orientation]);
  // The code on the paper opens this very paper on any phone (lib/reports/document-link.ts).
  const paper = usePaperLink(isOpen, plainHtml ?? "", title);
  const htmlContent = paper.html;
  const parts = useMemo(() => (drawsDesign ? readParts(htmlContent ?? "") : null), [drawsDesign, htmlContent]);
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== firstPath.current) {
      firstPath.current = pathname;
      if (isOpen) closePrint();
    }
  }, [pathname, isOpen, closePrint]);

  useEffect(() => { setPreviewLang(docLang || "en"); }, [docLang, isOpen]);

  // When the document exposes a rebuild fn, the language / orientation selectors
  // re-render the document from source instead of only restyling.
  const applyRebuild = (nextLang: string, nextOrientation: "portrait" | "landscape") => {
    if (!rebuild) return;
    try {
      const html = rebuild({ lang: nextLang, orientation: nextOrientation });
      updateHtml(html, nextLang);
    } catch { /* keep current preview on failure */ }
  };
  const chooseOrientation = (next: "portrait" | "landscape") => {
    setOrientation(next);
    if (canDesign) form.change({ orientation: next });
    applyRebuild(previewLang, next);
  };
  // a form kept in the other direction is built again in that direction, once, when it opens
  const rebuiltFor = useRef("");
  useEffect(() => {
    if (!isOpen) { rebuiltFor.current = ""; return; }
    if (!rebuild || !canDesign || !design.orientation || rebuiltFor.current === `${formKey}:${design.orientation}`) return;
    rebuiltFor.current = `${formKey}:${design.orientation}`;
    applyRebuild(docLang || "en", design.orientation);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the kept direction becomes known
  }, [isOpen, formKey, design.orientation, canDesign]);
  const [pages, setPages] = useState<number[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [making, setMaking] = useState<"pdf" | OfficeKind | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [isOpen, sourceHtml]);
  const [emailDoc, setEmailDoc] = useState<EmailDocument | null>(null);
  const fixedA4Pages = wantsFixedA4Pages(htmlContent || "");
  const linkedPaymentStatement = /^\s*(?:<!doctype html>\s*)?<html\b[^>]*\bdata-erp-linked-payment-statement=["']true["']/i.test(htmlContent || "");
  const strictDownload = fixedA4Pages || linkedPaymentStatement;
  const [fixedPdfStatus, setFixedPdfStatus] = useState<"idle" | "working" | "failed">("idle");
  useEffect(() => { setFixedPdfStatus("idle"); }, [htmlContent, isOpen]);

  // ── Paginated mode (documents that opt in with <html data-erp-paginate="true">) ──────────────
  // The document is split into real A4 sheets inside the iframe; the preview, Print and the PDF
  // download all use those same sheets, so nothing is clipped and the page count is real.
  const paginate = wantsPagination(htmlContent || "");
  const [paginatedCount, setPaginatedCount] = useState(0);
  const [paginatedHtml, setPaginatedHtml] = useState("");
  /** a document that is not cut into pages (a ready A4 voucher) is drawn once its frame has loaded */
  const [plainDrawn, setPlainDrawn] = useState(false);
  const [zoomMode, setZoomMode] = useState<"page" | "width" | "manual">("page");
  const [manualScale, setManualScale] = useState(1);
  const sheetMm = ownSheet ? { w: ownSheet.w, h: ownSheet.h } : redesigned && design.paper !== "a4" ? formSheetMm(design, orientation) : null;
  const layout = { orientation, sheet: sheetMm, marginMm: ownSheet ? (ownSheet.w < 120 ? 4 : 6) : redesigned ? designMargin(design) : undefined, textScale: ownSheet ? ownSheet.scale : redesigned ? design.textSize / 100 : undefined };
  const layoutKey = `${orientation}-${sheetMm ? `${sheetMm.w}x${sheetMm.h}` : "a4"}-${layout.marginMm ?? ""}-${layout.textScale ?? ""}-${redesigned ? [...(design.hideColumns ?? []), "+", ...(design.addColumns ?? [])].join("|") : ""}`;
  const designRef = useRef(design);
  designRef.current = design;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const layoutKeyRef = useRef(layoutKey);
  layoutKeyRef.current = layoutKey;
  const sheetPx = paperSizePx(orientation, sheetMm);
  const stackHeightPx = paginatedCount > 0
    ? paginatedCount * sheetPx.h + (paginatedCount - 1) * PAGE_GAP_PX
    : sheetPx.h;
  const [areaSize, setAreaSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!isOpen) return;
    const el = previewAreaRef.current;
    const read = () => setAreaSize({ w: el?.clientWidth ?? window.innerWidth, h: el?.clientHeight ?? window.innerHeight - 80 });
    read();
    window.addEventListener("resize", read);
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(read); ro.observe(el); }
    return () => { window.removeEventListener("resize", read); ro?.disconnect(); };
  }, [isOpen, paginate]);
  const PREVIEW_PAD = 24;
  const fitPageScale = Math.min((areaSize.w - PREVIEW_PAD * 2) / sheetPx.w, (areaSize.h - PREVIEW_PAD * 2) / sheetPx.h);
  const fitWidthScale = (areaSize.w - PREVIEW_PAD * 2) / sheetPx.w;
  const clampScale = (v: number) => Math.min(3, Math.max(0.15, Number.isFinite(v) && v > 0 ? v : 1));
  const viewScale = clampScale(zoomMode === "page" ? fitPageScale : zoomMode === "width" ? fitWidthScale : manualScale);
  const zoomBy = (factor: number) => { setManualScale(clampScale(viewScale * factor)); setZoomMode("manual"); };

  useEffect(() => { setPaginatedCount(0); setPaginatedHtml(""); }, [htmlContent, layoutKey]);
  useEffect(() => { setPlainDrawn(false); }, [sourceHtml, isOpen]);

  const runPagination = async () => {
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    if (!paginate || !doc || !doc.body || doc.documentElement.hasAttribute(PAGINATED_ATTR)) return;
    const { orientation: o, sheet, marginMm, textScale } = layoutRef.current;
    const startedFor = layoutKeyRef.current;
    unifyScreenAndPrintCss(doc);
    await waitForDocumentAssets(doc);
    if (doc.documentElement.hasAttribute(PAGINATED_ATTR)) return;
    const root = doc.getElementById("__frag") || doc.body;
    const docLangAttr = doc.documentElement.lang || previewLang || lang;
    const rtl = (doc.documentElement.dir || "").toLowerCase() === "rtl";
    const style = doc.createElement("style");
    style.setAttribute("data-erp-sheet-css", "true");
    style.textContent = paginatedSheetCss(o, { rtl, scope: root.id ? `#${root.id}` : "body", sheet, marginMm });
    doc.head.appendChild(style);
    setHeadings(columnHeadings(doc));
    const { hideColumns, addColumns } = designRef.current;
    if (marginMm !== undefined) applyColumns(doc, hideColumns, addColumns, sameHeading);
    if (marginMm !== undefined && !drawsDesign) markTitles(doc);
    const res = paginateDocument(doc, {
      orientation: o,
      sheet,
      marginMm,
      textScale,
      autoText: !textScale || textScale === 1,
      releaseHeights: marginMm !== undefined,
      rtl,
      root,
      pageLabel: (current, total) => t(docLangAttr, "pdfprev.page_of" as never, "Page {current} of {total}")
        .replace("{current}", String(current)).replace("{total}", String(total)),
    });
    if (layoutKeyRef.current !== startedFor) return;
    setPaginatedCount(res.pageCount);
    setCurrentPage(1);
    const serial = "<!doctype html>\n" + doc.documentElement.outerHTML.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    setPaginatedHtml(serial);
  };

  const scrollToPage = (pageNum: number) => {
    setCurrentPage(pageNum);
    const area = previewAreaRef.current;
    if (!area) return;
    area.scrollTo({ top: (pageNum - 1) * (sheetPx.h + PAGE_GAP_PX) * viewScale, behavior: "smooth" });
  };
  const onPreviewScroll = () => {
    if (!paginate || paginatedCount < 2) return;
    const area = previewAreaRef.current;
    if (!area) return;
    const step = (sheetPx.h + PAGE_GAP_PX) * viewScale;
    const idx = Math.floor((area.scrollTop + area.clientHeight * 0.35) / step);
    const next = Math.min(paginatedCount, Math.max(1, idx + 1));
    if (next !== currentPage) setCurrentPage(next);
  };

  // Scale the A4 sheet down to fit screen dimensions gracefully
  const previewAreaRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const paperWidthPx = orientation === "portrait" ? 794 : 1123; // 210mm / 297mm @ ~96dpi
  const paperHeightPx = orientation === "portrait" ? 1123 : 794;
  useEffect(() => {
    if (!isOpen) return;
    const recompute = () => {
      const availWidth = (previewAreaRef.current?.clientWidth ?? window.innerWidth) - 32;
      const availHeight = (previewAreaRef.current?.clientHeight ?? (window.innerHeight - 80)) - 32;
      const scaleX = availWidth / paperWidthPx;
      const scaleY = availHeight / paperHeightPx;
      const bestScale = Math.min(1, Math.max(0.3, Math.min(scaleX, scaleY)));
      setFitScale(bestScale);
    };
    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
  }, [isOpen, orientation, paperWidthPx, paperHeightPx, pages.length]);

  useEffect(() => {
    if (isOpen && htmlContent) {
      // Estimate pages (very rough estimate based on sheet class if used, or just default to 1)
      // Estimate pages dynamically:
      // 1. Explicit meta count (e.g. meta name="erp-page-count")
      // 2. Count of sheet classes if multi-sheet HTML
      // 3. Dynamic row count estimation for large tables
      const metaMatch = htmlContent.match(/<meta\s+name=["']erp-page-count["']\s+content=["'](\d+)["']/i);
      const metaPages = metaMatch ? parseInt(metaMatch[1], 10) : 0;

      const sheetCount = (htmlContent.match(/class="sheet"/g) || []).length;

      let detectedPages = 1;
      if (metaPages > 0) {
        detectedPages = metaPages;
      } else if (sheetCount > 0) {
        detectedPages = sheetCount;
      } else {
        const rowCount = (htmlContent.match(/<tr\b[^>]*>/gi) || []).length;
        const wantsLandscape = htmlWantsLandscape(htmlContent);
        const firstCap = wantsLandscape ? 14 : 28;
        const nextCap = wantsLandscape ? 22 : 36;
        if (rowCount > firstCap) {
          detectedPages = 1 + Math.ceil((rowCount - firstCap) / nextCap);
        }
      }

      setPages(Array.from({ length: Math.max(1, detectedPages) }, (_, i) => i + 1));
      setCurrentPage(1);
      // Honour the orientation the report builder chose: many wide registers ship
      // `@page { size: A4 landscape }`. Opening them in the modal's default
      // portrait crushes 20+ columns into per-character wrapping. Detect and
      // default to the document's own orientation (user can still toggle).
      const openedHtml = drawsDesign ? sourceHtml : htmlContent;
      // A wide table (9+ columns) with no explicit page size also opens landscape (slim A4 standard).
      const wantsLandscape = htmlWantsLandscape(openedHtml);
      setOrientation(canDesign && design.orientation ? design.orientation : wantsLandscape ? "landscape" : "portrait");
    }
  }, [isOpen, htmlContent, sourceHtml, drawsDesign, canDesign, design.orientation]);

  useEffect(() => {
    // Only while the preview is open, and then back to what it was. This modal is mounted on every page: writing "auto" on the body
    // made it a scroll box of its own, so the left menu and the top bar (position: sticky) went up with the page (owner 31-Dec-2026).
    if (!isOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [isOpen]);

  // "Print", "Download PDF" and "Send PDF on WhatsApp" of a ⋮ menu: the same buttons as below, pressed once when the pages are drawn
  const startNow = useRef<(what: "print" | "pdf" | "whatsapp") => Promise<void>>(async () => {});
  const startedFor = useRef("");
  useEffect(() => {
    if (!isOpen) { startedFor.current = ""; return; }
    if (!start || !(paginate ? paginatedCount > 0 : plainDrawn) || startedFor.current === sourceHtml) return;
    startedFor.current = sourceHtml;
    void startNow.current(start);
  }, [isOpen, start, paginate, paginatedCount, plainDrawn, sourceHtml]);

  if (!isOpen) return null;

  const handlePrint = () => {
    paper.used();
    if (linkedPaymentStatement) {
      // Native printing has its own browser pagination and stays searchable. Use
      // the unpaged source so a long single row cannot clip in a fixed preview sheet.
      const native = document.createElement("iframe");
      native.setAttribute("aria-hidden", "true");
      native.style.cssText = "position:fixed;left:-10000px;top:0;border:0;width:794px;height:1123px;";
      native.onload = async () => {
        const doc = native.contentDocument;
        const win = native.contentWindow;
        if (!doc || !win) { native.remove(); return; }
        await waitForDocumentAssets(doc);
        const cleanupTimer = window.setTimeout(() => native.remove(), 120_000);
        win.addEventListener("afterprint", () => {
          window.clearTimeout(cleanupTimer);
          native.remove();
        }, { once: true });
        win.focus();
        win.print();
      };
      native.srcdoc = sanitizedHtml + `<style>@page{size:A4 ${orientation}} .no-print-toolbar,.custom-modal-overlay{display:none!important}</style>`;
      document.body.appendChild(native);
      return;
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.print();
    }
  };

  // Every finished PDF is saved (unless it is only wanted for email) and then offered in the email window.
  const handleDownloadPdf = async (saveToDisk = true) => {
    paper.used();
    const sink = (blob: Blob, name: string) => {
      if (saveToDisk) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setEmailDoc({ blob, filename: name, title: title || "ERP Document", message: message?.(previewLang || lang) });
    };
    // Generate PDF from the bundled html2pdf.js dependency. Keeping this local
    // avoids a CDN/network dependency in offline/VPS environments.
    const safeName = (title || "ERP-Report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "erp-report";
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `${safeName}-${timestamp}.pdf`;

    // Never let a linked-payment statement fall back to the single-sheet capture.
    if (linkedPaymentStatement) {
      if (fixedPdfStatus === "working") return;
      setFixedPdfStatus("working");
      try {
        const doc = iframeRef.current?.contentDocument;
        if (!doc?.documentElement.hasAttribute(PAGINATED_ATTR) || paginatedCount < 1) {
          throw new Error("Statement pages are not ready");
        }
        await waitForDocumentAssets(doc);
        const pages = Array.from(doc.querySelectorAll(".erp-pages > .erp-page"));
        if (pages.length !== paginatedCount || pages.some(page => {
          const inner = page.querySelector(".erp-page-inner")?.getBoundingClientRect();
          const body = page.querySelector<HTMLElement>(".erp-page-body");
          const content = body?.getBoundingClientRect();
          // Test transformed physical bounds; scrollHeight can include the unscaled layout.
          return !inner || !body || !content || content.bottom > inner.bottom + 2 ||
            content.right > inner.right + 2 || content.left < inner.left - 2 ||
            body.scrollWidth > body.clientWidth + 2;
        })) throw new Error("Statement content exceeds its paginated sheet");
        await downloadPaginatedSheetsPdf(doc, orientation, filename, { sink });
        setFixedPdfStatus("idle");
      } catch (err) {
        console.error("Local Purchase statement PDF download failed", err);
        setFixedPdfStatus("failed");
      }
      return;
    }

    // The opted-in document is already paged. Never repaginate it or fall back to a clipped capture.
    if (fixedA4Pages) {
      if (fixedPdfStatus === "working") return;
      setFixedPdfStatus("working");
      try {
        const doc = iframeRef.current?.contentDocument;
        if (!doc) throw new Error("Fixed A4 print preview is not ready");
        await waitForDocumentAssets(doc);
        await downloadPaginatedSheetsPdf(doc, "portrait", filename, { fixedA4Pages: true, sink });
        setFixedPdfStatus("idle");
      } catch (err) {
        console.error("Fixed A4 PDF download failed", err);
        setFixedPdfStatus("failed");
      }
      return;
    }

    try {
      // Paginated preview: rasterise exactly the sheets on screen.
      if (paginate && iframeRef.current?.contentDocument?.documentElement.hasAttribute(PAGINATED_ATTR)) {
        await downloadPaginatedSheetsPdf(iframeRef.current.contentDocument, orientation, filename, { sheet: sheetMm, sink });
        return;
      }
      // A ready A4 voucher (Cash Roznamcha, one payment): exactly the sheet on the screen. The capture below loses its styles.
      const ready = fixedVoucherPortrait && !paginate ? Array.from(iframeRef.current?.contentDocument?.querySelectorAll<HTMLElement>("body > .sheet") ?? []) : [];
      if (ready.length === 1 && ready[0].getBoundingClientRect().height <= paperSizePx("portrait").h + 2) {
        await waitForDocumentAssets(iframeRef.current!.contentDocument!);
        await downloadPaginatedSheetsPdf(iframeRef.current!.contentDocument!, "portrait", filename, { pages: ready, sink });
        return;
      }
      // Preferred path: paginate the report's data table into real A4 pages (all rows, repeated
      // column header, PAGE x / N) — the raw iframe capture below clips to a single sheet.
      try {
        await renderPaginatedPdf({
          html: sanitizedHtml,
          orientation,
          filename,
          sink,
          pageWord: translateHeader(previewLang, "PAGE"),
          rtl: ["ur", "ar", "fa", "ps"].includes(previewLang),
        });
        return;
      } catch (paginateError) {
        console.warn("Paginated PDF failed, using legacy capture", paginateError);
      }
      if (iframeRef.current?.contentDocument) {
          const element = iframeRef.current.contentDocument.body;
          // Match the PDF page orientation to the report's own @page rule so wide
          // (landscape) ledger/journal reports are not squashed into portrait.
          const docHtml = iframeRef.current.contentDocument.documentElement?.outerHTML || "";
          const isLandscape = /@page[^}]*size:\s*A4\s+landscape/i.test(docHtml);
          const pdfOrientation: "portrait" | "landscape" = isLandscape ? "landscape" : "portrait";
          const opt = {
            margin: 10,
            filename: filename,
            image: { type: "jpeg" as const, quality: 0.85 },
            html2canvas: { scale: 1.5, useCORS: true, logging: false },
            pagebreak: { mode: ["css", "legacy"] },
            jsPDF: { orientation: pdfOrientation, unit: "mm" as const, format: "a4" as const, compress: true }
          };

          const html2pdfModule: any = await import("html2pdf.js");
          const html2pdf = html2pdfModule.default || html2pdfModule;
          sink(await html2pdf().set(opt).from(element).outputPdf("blob"), filename);
      }
    } catch (error) {
      console.error("PDF download error:", error);
      // Fallback to print dialog
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.print();
      }
    }
  };

  /** Excel and Word, made from the same document that is shown here: its language, its hidden columns, every row. */
  const handleDownloadOffice = async (kind: OfficeKind) => {
    if (making) return;
    paper.used();
    setMaking(kind);
    setFailed(false);
    try {
      const { officeFile } = await import("@/lib/reports/document-office-download");
      const { blob, name } = await officeFile(kind, {
        html: sanitizedHtml,
        title: title || tt("pdfprev.doc_title_fallback", "Document"),
        landscape: orientation === "landscape" && !fixedVoucherPortrait,
        widthPx: paginate ? sheetPx.w : fixedVoucherPortrait ? 794 : paperWidthPx,
        prepare: (doc) => { if (redesigned) applyColumns(doc, design.hideColumns, design.addColumns, sameHeading); },
      });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      console.error(`${kind} download failed`, error);
      setFailed(true);
    } finally {
      setMaking(null);
    }
  };
  const handlePdfButton = async () => {
    if (making) return;
    setMaking("pdf");
    try { await handleDownloadPdf(); } finally { setMaking(null); }
  };

  const handleDownloadHtml = () => {
    const safeName = (title || "ERP-Report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "erp-report";
    const filename = `${safeName}-${new Date().toISOString().slice(0, 10)}.html`;
    // injectedHtml is the report body the iframe already renders (report builder output,
    // already in the selected language + RTL/LTR + scope-filtered) plus @page sizing.
    // No session/cookie/token data is present in it.
    const blob = new Blob([(paginate && paginatedHtml) || injectedHtml || htmlContent], { type: "text/html;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    if (iframeRef.current?.contentWindow) {
      try {
        const win = iframeRef.current.contentWindow as any;
        if (typeof win.downloadCsv === "function") {
          win.downloadCsv();
          return;
        }
      } catch (e) {
        console.warn("Direct iframe downloadCsv failed", e);
      }
    }
    // Fallback: extract table rows to CSV
    try {
      const doc = iframeRef.current?.contentDocument;
      const table = doc?.querySelector("table.data-table");
      if (table) {
        const rows = Array.from(table.querySelectorAll("tr"));
        const csv = rows
          .map((row) =>
            Array.from(row.children)
              .map((cell) => `"${(cell.textContent || "").trim().replace(/"/g, '""')}"`)
              .join(",")
          )
          .join("\n");
        const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${(title || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.warn("Fallback CSV extraction failed", e);
    }
  };

  const linkedStatementDraft = () => [
    title || translateHeader(previewLang, "Payment Statement"),
    translateHeader(previewLang, "Payment history may be incomplete. Settlement not verified."),
    translateHeader(previewLang, "Download and attach the PDF yourself if needed."),
  ].join("\n\n");

  const handleShareWhatsApp = async () => {
    if (linkedPaymentStatement) {
      window.open(`https://wa.me/?text=${encodeURIComponent(linkedStatementDraft())}`, "_blank");
      return;
    }
    // 1. Download/prepare the PDF first so the user has the official file ready to attach
    try {
      await handleDownloadPdf();
      setEmailDoc(null); // WhatsApp was chosen, not email
    } catch {
      // Continue to messaging window
    }
    // 2. Open WhatsApp Web / app with clear professional handover message
    const msg = encodeURIComponent(message?.(previewLang || lang) ?? documentShareMessage(previewLang || lang, { title }));
    return Boolean(window.open(`https://wa.me/?text=${msg}`, '_blank'));
  };
  startNow.current = async (what) => {
    if (what === "print") {
      // closed when the printer window is; a browser that does not say so leaves the paper open with its own buttons
      iframeRef.current?.contentWindow?.addEventListener("afterprint", () => closePrint(), { once: true });
      handlePrint();
      return;
    }
    setMaking("pdf");
    try {
      if (what === "pdf") { await handleDownloadPdf(); setEmailDoc(null); closePrint(); }
      // a blocked WhatsApp window: the paper stays open with its own WhatsApp button
      else if (await handleShareWhatsApp()) closePrint();
    } finally { setMaking(null); }
  };

  const handleShareEmail = async () => {
    if (linkedPaymentStatement) {
      const subject = encodeURIComponent(title || translateHeader(previewLang, "Payment Statement"));
      window.open(`mailto:?subject=${subject}&body=${encodeURIComponent(linkedStatementDraft())}`, "_blank");
      return;
    }
    // Build the PDF and open the email window with it attached; nothing is sent until the user presses Send.
    await handleDownloadPdf(false);
  };

  // Inject dynamic styles into the iframe for orientation and paper size.
  // The report HTML ships its own screen toolbar (.no-print-toolbar) for the
  // standalone popup-window fallback; inside this modal it duplicates the
  // toolbar above, so hide it here.
  //
  // Report builders historically embed `<script>…window.print()…</script>`
  // (gated on an `autoPrint` flag) for the legacy popup-window path. Inside this
  // preview iframe that script fires an *immediate* native print dialog on load,
  // bypassing the preview and freezing the renderer. Strip any auto-print
  // script — the user drives Print / Save-as-PDF from the toolbar above.
  // ...and every form printed from here carries the Damaan Business Group seal faint in the centre (owner 25-Dec-2026).
  // Every non-fixed document also gets the slim A4 safety net (thin grid lines, no "…" cut-off,
  // repeated headers, compact wide tables) — lib/reports/slim-print-css.ts. Fixed A4 sheets keep their exact layout.
  const strippedHtml = (htmlContent || "").replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    (block) => (/window\.print\s*\(|__ERP_A4_AUTOPRINT__/.test(block) ? "" : block)
  );
  const sanitizedHtml = withGroupSeal(fixedA4Pages ? strippedHtml : injectSlimPrintCss(strippedHtml));
  const fixedVoucherPortrait = fixedA4Pages || /^<!doctype html>\s*<html\b[^>]*\bdata-voucher-portrait="true"/i.test(sanitizedHtml);
  const scrollPreview = fixedA4Pages || /<html\b[^>]*\bdata-scroll-print-preview="true"/i.test(sanitizedHtml);

  const injectedHtml = fixedA4Pages ? sanitizedHtml : paginate ? `
    ${sanitizedHtml}
    <style>.no-print-toolbar, .screen-only { display: none !important; }</style>
  ` : `
    ${sanitizedHtml}
    <style>
      @page {
        size: A4 ${orientation} !important;
        /* Real printers cannot print edge-to-edge: keep the report's own page margins
           (also required for the PAGE x / N margin boxes). */
        margin: 6mm 6mm 11mm 6mm !important;
      }
      @media print {
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          /* screen-only 100vh minimums push iOS/Safari prints onto an empty extra page */
          min-height: 0 !important;
          height: auto !important;
        }
        .no-print-toolbar, .screen-only { display: none !important; }
        .wrap {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
      }
      @media screen {
        * {
          box-sizing: border-box !important;
        }
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          overflow: hidden !important;
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
          width: 100% !important;
          height: 100% !important;
        }
        html:not([data-scroll-print-preview])::-webkit-scrollbar, html:not([data-scroll-print-preview]) body::-webkit-scrollbar {
          display: none !important;
          width: 0 !important;
          height: 0 !important;
        }
        html[data-scroll-print-preview] {
          overflow-y: auto !important;
          scrollbar-width: auto !important;
          -ms-overflow-style: auto !important;
        }
        html[data-scroll-print-preview] body {
          overflow: visible !important;
          height: auto !important;
        }
        .no-print-toolbar { display: none !important; }
        .wrap {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          min-height: 0 !important;
          height: 100% !important;
          width: 100% !important;
          gap: 0 !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          box-sizing: border-box !important;
        }
        .sheet-scalable-viewport {
          transform: none !important;
          max-width: 100% !important;
          width: 100% !important;
          height: 100% !important;
          box-sizing: border-box !important;
        }
        .sheet {
          width: 100% !important;
          max-width: 100% !important;
          min-height: ${orientation === "portrait" ? "297mm" : "210mm"} !important;
          height: ${orientation === "portrait" ? "297mm" : "210mm"} !important;
          border: none !important;
          box-shadow: none !important;
          border-radius: 0 !important;
          margin: 0 !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
        }
      }
    </style>
  `;

  const designPanel = designOpen && (
    <FormDesignPanel form={form} headings={headings} hasOriginal={!drawsDesign} panel={sidePanel} parts={parts} formKey={formKey} canDesign={canDesign} orientation={orientation} onOrientation={chooseOrientation} onClose={() => setDesignOpen(false)}>
          {usePrintTemplates && design.design === "original" && (
            <select
              value={printTemplate}
              aria-label={tt("invtpl.print_templates", "Print Templates")}
              title={tt("invtpl.print_templates", "Print Templates")}
              onChange={(event) => {
                const next = event.target.value as PrintTemplateStyle;
                setPrintTemplate(next);
                try { localStorage.setItem(templateStorageKey, next); } catch { /* session-only setting */ }
              }}
              className="min-h-11 w-full rounded border border-slate-600 bg-slate-800 px-2 text-base text-slate-100"
            >
              <option value="original">{tt("report.reset_default", "Reset to Default")}</option>
              <option value="modern">{tt("invtpl.style_modern", "Modern")}</option>
              <option value="professional">{tt("invtpl.style_professional", "Professional")}</option>
              <option value="shipping">{tt("invtpl.style_shipping", "Shipping")}</option>
              <option value="compact">{tt("report.density_compact", "Compact")}</option>
              <option value="high_contrast">{tt("invtpl.high_contrast", "High Contrast")}</option>
            </select>
          )}
    </FormDesignPanel>
  );

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="fixed inset-0 z-[10050] flex flex-col bg-[#1e293b] text-slate-100 font-sans">
      {/* Top Navigation Bar — wraps on narrow screens so the Download action is never clipped */}
      <div className="min-h-14 shrink-0 bg-[#0f172a] border-b border-slate-700 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-1.5 sm:px-4">

        {/* Left: Brand & Menu */}
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="ghost" size="icon" className="text-slate-300 hover:text-white" onClick={closePrint} title={tt("common.close", "Close")}>
            <X className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-2 text-white font-semibold">
            <Menu className="hidden w-5 h-5 text-slate-400 sm:inline" />
            <span className="hidden md:inline">{title || tt("pdfprev.doc_title_fallback", "Document")}</span>
          </div>
        </div>

        {/* Center: Controls */}
        <div className="flex max-w-full items-center gap-2 overflow-x-auto [&>*]:shrink-0 sm:gap-4 bg-[#1e293b] p-1.5 rounded-lg border border-slate-700">
          {!fixedVoucherPortrait && <button
            onClick={() => chooseOrientation(orientation === "portrait" ? "landscape" : "portrait")}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded text-slate-200 transition-colors"
          >
            <LayoutList className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{orientation === "portrait" ? tt("pdfprev.portrait", "Portrait") : tt("pdfprev.landscape", "Landscape")}</span>
          </button>}

          {rebuild && (
            <select
              value={previewLang}
              onChange={(e) => { setPreviewLang(e.target.value); applyRebuild(e.target.value, orientation); }}
              className="bg-slate-800 text-slate-200 text-xs px-2 py-1 rounded outline-none border-none cursor-pointer"
              title={tt("pdfprev.document_language", "Document Language")}
            >
              {DOC_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          )}

          <button
            type="button"
            aria-expanded={designOpen}
            onClick={() => setDesignOpen(!designOpen)}
            className="flex items-center gap-1.5 rounded bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 aria-expanded:bg-blue-600 aria-expanded:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{studioWord("settings", lang)}</span>
          </button>
          {canDesign && <PanelButtons panel={sidePanel} className="flex items-center gap-1.5 rounded bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 aria-expanded:bg-blue-600 aria-expanded:text-white" />}

          {!scrollPreview && <div className="hidden text-xs font-medium text-slate-300 px-2 border-x border-slate-700 sm:block">
            {tt("pdfprev.page_of", "Page {current} of {total}").replace("{current}", String(currentPage)).replace("{total}", String(paginate ? Math.max(1, paginatedCount) : pages.length))}
          </div>}

          <span className="hidden text-[11px] font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700 select-none sm:inline">
            {sheetMm ? translateHeader(previewLang || lang, PAPERS.find((p) => p.id === design.paper)?.name ?? `${sheetMm.w} × ${sheetMm.h}`) : "A4"}
          </span>

          {paginate && (
            <div className="hidden items-center gap-0.5 sm:flex" role="group" aria-label={tt("pdfprev.zoom", "Zoom")}>
              <button type="button" onClick={() => zoomBy(1 / 1.2)} className="rounded p-1 text-slate-300 hover:bg-slate-700 hover:text-white" title={tt("pdfprev.zoom_out", "Zoom out")} aria-label={tt("pdfprev.zoom_out", "Zoom out")}>
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[3rem] text-center text-[11px] font-semibold tabular-nums text-slate-300" dir="ltr">{Math.round(viewScale * 100)}%</span>
              <button type="button" onClick={() => zoomBy(1.2)} className="rounded p-1 text-slate-300 hover:bg-slate-700 hover:text-white" title={tt("pdfprev.zoom_in", "Zoom in")} aria-label={tt("pdfprev.zoom_in", "Zoom in")}>
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setZoomMode("page")} className={`rounded p-1 hover:bg-slate-700 hover:text-white ${zoomMode === "page" ? "bg-slate-700 text-white" : "text-slate-300"}`} title={tt("pdfprev.fit_page", "Fit page")} aria-label={tt("pdfprev.fit_page", "Fit page")}>
                <Maximize className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setZoomMode("width")} className={`rounded p-1 hover:bg-slate-700 hover:text-white ${zoomMode === "width" ? "bg-slate-700 text-white" : "text-slate-300"}`} title={tt("pdfprev.fit_width", "Fit width")} aria-label={tt("pdfprev.fit_width", "Fit width")}>
                <MoveHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <Button variant="ghost" size="sm" className="hidden text-slate-300 hover:text-green-400 hover:bg-slate-800 gap-1 text-xs sm:inline-flex" onClick={handleShareWhatsApp} title={tt("pdfprev.share_whatsapp", "Share via WhatsApp")} aria-label={tt("pdfprev.share_whatsapp", "Share via WhatsApp")}>
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden min-[2100px]:inline">WhatsApp</span>
          </Button>
          <Button variant="ghost" size="sm" className="hidden text-slate-300 hover:text-blue-400 hover:bg-slate-800 gap-1 text-xs sm:inline-flex" onClick={handleShareEmail} title={tt("pdfprev.email_document", "Email Document")} aria-label={tt("pdfprev.email_document", "Email Document")}>
            <Mail className="w-3.5 h-3.5" />
            <span className="hidden min-[2100px]:inline">{tt("pdfprev.email", "Email")}</span>
          </Button>

          {/* Every document of the ERP goes out as PDF, Excel or Word */}
          {([["pdf", "PDF", FileText, "text-rose-400", handlePdfButton], ["excel", "Excel", FileSpreadsheet, "text-emerald-400", () => handleDownloadOffice("excel")], ["word", "Word", FileText, "text-sky-400", () => handleDownloadOffice("word")]] as const).map(([kind, name, Icon, tone, run]) => (
            <Button
              key={kind}
              variant="outline"
              size="sm"
              data-testid={`print-download-${kind}`}
              aria-busy={making === kind}
              className="border-slate-600 bg-slate-800 px-2 text-slate-200 hover:bg-slate-700 hover:text-white gap-1 text-xs font-semibold sm:px-3"
              disabled={making !== null || (kind === "pdf" && strictDownload && fixedPdfStatus === "working")}
              onClick={() => void run()}
              title={`${tt("common.download", "Download")}: ${name}`}
            >
              <Icon className={`w-3.5 h-3.5 ${tone}`} aria-hidden="true" />
              <span dir="ltr">{making === kind ? "…" : name}</span>
            </Button>
          ))}

          {/* Other files */}
          <div className="relative">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-300 hover:bg-slate-800 hover:text-white"
              onClick={() => setDownloadMenuOpen((v) => !v)}
              title={tt("pdfprev.download_options", "Download Options")}
              aria-label={tt("pdfprev.download_options", "Download Options")}
            >
              <MoreVertical className="w-4 h-4" />
            </Button>
            {downloadMenuOpen && (
              <div
                className="absolute end-0 top-full z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-700 bg-[#0f172a] p-1.5 shadow-2xl animate-in fade-in zoom-in-95"
                onMouseLeave={() => setDownloadMenuOpen(false)}
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 text-left transition-colors"
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    handleDownloadHtml();
                  }}
                >
                  <Download className="h-4 w-4 text-blue-400" />
                  <div>
                    <div className="text-white font-bold">{tt("pdfprev.download_html_report", "Download HTML Report")}</div>
                    <div className="text-[10px] text-slate-400">{tt("pdfprev.download_html_desc", "Offline interactive report file")}</div>
                  </div>
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 text-left transition-colors"
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    handleDownloadCsv();
                  }}
                >
                  <Share2 className="h-4 w-4 text-emerald-400" />
                  <div>
                    <div className="text-white font-bold">CSV</div>
                    <div className="text-[10px] text-slate-400">{tt("pdfprev.export_csv_desc", "Raw spreadsheet table data")}</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <div className="w-px h-6 bg-slate-700 mx-1"></div>
          <Button variant="default" size="sm" className="bg-blue-600 hover:bg-blue-500 text-white gap-2 font-bold text-xs shadow-lg shadow-blue-900/20" onClick={handlePrint}>
            <Printer className="w-4 h-4" />
            <span>{tt("common.print", "Print")}</span>
          </Button>
        </div>
      </div>

      {(failed || (strictDownload && fixedPdfStatus === "failed")) && (
        <div role="alert" className="flex items-center gap-2 bg-rose-950 px-3 py-2 text-sm text-rose-100">
          <span>{tt("docmgr.download_failed", "Failed to download document")}</span>
          <button type="button" onClick={handlePrint} className="font-bold underline">
            {tt("common.print", "Print")}
          </button>
        </div>
      )}

      {paginate ? (
        <div className="flex min-h-0 flex-1 overflow-hidden max-md:flex-col">
          {/* Start-side page list: real thumbnails of the paginated sheets (flips to the right in RTL) */}
          <aside className="hidden w-44 shrink-0 flex-col border-e border-slate-700 bg-[#0f172a] md:flex rtl:md:order-last rtl:md:border-e-0 rtl:md:border-s" aria-label={tt("pdfprev.pages", "Pages")}>
            <div className="flex items-center justify-between border-b border-slate-700 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <span>{tt("pdfprev.pages", "Pages")}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 tabular-nums text-slate-200" dir="ltr">{paginatedCount || "…"}</span>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {paginatedCount === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">{tt("pdfprev.preparing_pages", "Preparing pages…")}</div>
              ) : (
                <PageThumbnails
                  html={paginatedHtml}
                  count={paginatedCount}
                  sheetW={sheetPx.w}
                  sheetH={sheetPx.h}
                  current={currentPage}
                  onSelect={scrollToPage}
                  label={(n) => tt("pdfprev.page_n", "Page {n}").replace("{n}", String(n))}
                />
              )}
            </div>
          </aside>

          {designPanel}
          <div ref={previewAreaRef} onScroll={onPreviewScroll} className="relative flex-1 overflow-auto bg-[#1e293b] custom-scrollbar" style={{ padding: PREVIEW_PAD }}>
            {paginatedCount === 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-3 z-10 text-center text-xs font-semibold text-slate-300">
                {tt("pdfprev.preparing_pages", "Preparing pages…")}
              </div>
            )}
            <div dir="ltr" style={{ width: sheetPx.w * viewScale, height: stackHeightPx * viewScale, margin: "0 auto", flex: "0 0 auto" }}>
              <div style={{ width: sheetPx.w, height: stackHeightPx, transform: `scale(${viewScale})`, transformOrigin: "top left", opacity: paginatedCount === 0 ? 0 : 1 }}>
                <iframe
                  key={`${layoutKey}-${htmlContent.length}`}
                  ref={iframeRef}
                  srcDoc={injectedHtml}
                  onLoad={() => { void runPagination(); }}
                  scrolling="no"
                  className="block border-none"
                  style={{ width: sheetPx.w, height: stackHeightPx, overflow: "hidden", background: "transparent" }}
                  title={tt("pdfprev.preview_title", "PDF Preview")}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden max-md:flex-col">
        {/* Left Sidebar: Thumbnails (only shown if multi-page) */}
        {pages.length > 1 && (
          <div className="w-48 bg-[#0f172a] border-r border-slate-700 flex flex-col hidden md:flex overflow-y-auto custom-scrollbar">
            <div className="p-4 flex flex-col gap-4">
              {pages.map((pageNum) => (
                <div 
                  key={pageNum}
                  onClick={() => setCurrentPage(pageNum)}
                  className={`flex flex-col items-center gap-2 cursor-pointer group`}
                >
                  <div className={`w-28 h-40 bg-white rounded shadow-sm relative overflow-hidden transition-all duration-200 ${currentPage === pageNum ? "ring-2 ring-blue-500 ring-offset-2 ring-offset-[#0f172a]" : "opacity-70 group-hover:opacity-100"}`}> 
                    {/* Thumbnail Placeholder */}
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-100 text-slate-300">
                      <FileText className="w-8 h-8" />
                    </div>
                    {/* Faux Watermark for aesthetic */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-5">
                      <span className="text-black font-bold text-xs rotate-[-45deg]">DGT LLC</span>
                    </div>
                  </div>
                  <span className={`text-xs font-medium ${currentPage === pageNum ? "text-blue-400" : "text-slate-400"}`}> 
                    {pageNum}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main Preview Area */}
        {designPanel}
        <div ref={previewAreaRef} className="flex-1 bg-[#1e293b] p-4 sm:p-8 overflow-auto flex items-center justify-center custom-scrollbar">
          {/* Outer box reserves the *scaled* footprint */}
          <div
            style={{
              width: paperWidthPx * fitScale,
              height: paperHeightPx * fitScale,
              flex: "0 0 auto",
            }}
          >
            <div
              className="shadow-2xl rounded-sm transition-all duration-300 ease-in-out overflow-hidden"
              style={{
                width: orientation === "portrait" ? "210mm" : "297mm",
                height: orientation === "portrait" ? "297mm" : "210mm",
                transform: `scale(${fitScale})`,
                transformOrigin: "top left",
              }}
            >
               <iframe
                  ref={iframeRef}
                  srcDoc={injectedHtml}
                  onLoad={() => { const doc = iframeRef.current?.contentDocument; if (doc?.body) { setHeadings(columnHeadings(doc)); setPlainDrawn(true); } }}
                  scrolling={scrollPreview ? "auto" : "no"}
                  className="w-full h-full border-none block"
                  style={{
                    width: orientation === "portrait" ? "210mm" : "297mm",
                    height: orientation === "portrait" ? "297mm" : "210mm",
                    overflow: "hidden",
                  }}
                  title={tt("pdfprev.preview_title", "PDF Preview")}
               />
            </div>
          </div>
        </div>
      </div>
      )}

      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: #0f172a; 
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #334155; 
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #475569; 
        }
      `}} />
      {emailDoc && <DocumentEmailDialog doc={emailDoc} onClose={() => setEmailDoc(null)} />}
    </div>
  );
}

/**
 * Real page thumbnails: one scaled copy of the paginated document (pages stacked with a wider gap
 * that leaves room for the "Page N" caption), with a clickable overlay per sheet.
 */
function PageThumbnails({
  html, count, sheetW, sheetH, current, onSelect, label,
}: {
  html: string;
  count: number;
  sheetW: number;
  sheetH: number;
  current: number;
  onSelect: (page: number) => void;
  label: (n: number) => string;
}) {
  const THUMB_W = 120;
  const CAPTION = 30;
  const s = THUMB_W / sheetW;
  const thumbH = sheetH * s;
  const gapUnscaled = CAPTION / s;
  const stackH = count * sheetH + (count - 1) * gapUnscaled;
  const thumbDoc = html
    ? html.replace(/<\/head>/i, `<style>html .erp-pages, html body .erp-pages, html #__frag .erp-pages { gap:${gapUnscaled}px !important; } html, body { overflow:hidden !important; } .erp-page { box-shadow:none !important; }</style></head>`)
    : "";
  const frameRef = useRef<HTMLIFrameElement>(null);
  return (
    <div className="relative mx-auto my-3" style={{ width: THUMB_W, height: count * thumbH + count * CAPTION }}>
      <div dir="ltr" className="pointer-events-none absolute left-0 top-0" style={{ width: THUMB_W, height: stackH * s, overflow: "hidden" }}>
        <div style={{ width: sheetW, height: stackH, transform: `scale(${s})`, transformOrigin: "top left" }}>
          <iframe
            ref={frameRef}
            srcDoc={thumbDoc}
            tabIndex={-1}
            aria-hidden="true"
            scrolling="no"
            style={{ width: sheetW, height: stackH, border: 0, display: "block", background: "transparent" }}
          />
        </div>
      </div>
      {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onSelect(n)}
          aria-current={n === current ? "page" : undefined}
          className="group absolute left-0 flex w-full flex-col items-center"
          style={{ top: (n - 1) * (thumbH + CAPTION), height: thumbH + CAPTION }}
          title={label(n)}
        >
          <span
            className={`block w-full rounded-sm transition-all ${n === current ? "ring-2 ring-blue-500 ring-offset-2 ring-offset-[#0f172a]" : "ring-1 ring-slate-600 group-hover:ring-slate-400"}`}
            style={{ height: thumbH }}
          />
          <span className={`mt-1 text-[11px] font-semibold ${n === current ? "text-blue-400" : "text-slate-400"}`}>{label(n)}</span>
        </button>
      ))}
    </div>
  );
}
