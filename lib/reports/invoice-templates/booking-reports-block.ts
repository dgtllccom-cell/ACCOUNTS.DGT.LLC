/**
 * The booking's four step reports (loading, goods, payment, final contract) on printed documents (owner 31-Dec-2026).
 * A long report is printed with its own lines and numbered points — never squeezed into one justified paragraph — and in
 * one of four layouts the user picks in the print window: one under the other, three columns, a 2 × 2 grid, or a timeline.
 * Every invoice, packing list, tax invoice and order carries them on an extra "Booking reports" sheet; the contract keeps
 * them on its second sheet. Pure HTML / CSS; scoped under .brx so it never touches the document's own styles.
 */
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import { t as tUi } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { esc, isReal } from "./shared";
import { splitReportPoints } from "@/lib/reports/report-text";
import { sameHeading } from "@/lib/i18n/print-documents";

export const REPORT_LAYOUTS = ["stacked", "columns", "grid", "timeline"] as const;
export type ReportLayout = (typeof REPORT_LAYOUTS)[number];
export type ReportLayoutChoice = ReportLayout | "none";
export const REPORT_LAYOUT_STORAGE_KEY = "erp_report_layout";

type Reports = NonNullable<TradeDocumentInput["bookingReports"]>;

const NUMBERED = /^\s*(\d{1,2})[.)]\s+(.*)$/;

/** One report text as readable HTML: its own lines, its numbered points as a list, the first short line as a heading. */
export function formatReportText(text: string | null | undefined): string {
  const raw = splitReportPoints(String(text ?? "").replace(/\r\n?/g, "\n")).trim();
  if (!raw) return "";
  const lines = raw.split("\n");
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(`<ol>${list.join("")}</ol>`); list = []; } };
  lines.forEach((line, i) => {
    const l = line.trim();
    if (!l) { flush(); return; }
    const m = NUMBERED.exec(l);
    if (m) { list.push(`<li dir="auto"><b class="n">${esc(m[1])}</b><span>${esc(m[2])}</span></li>`); return; }
    flush();
    const heading = i === 0 && lines.length > 1 && l.length <= 110 && !/[.:;،؛۔]$/.test(l);
    out.push(heading ? `<h5 dir="auto">${esc(l)}</h5>` : `<p dir="auto">${esc(l)}</p>`);
  });
  flush();
  return out.join("");
}

export function hasReports(rep: Reports | null | undefined): rep is Reports {
  return Boolean(rep && [rep.loading, rep.quantity, rep.payment, rep.final].some((v) => isReal(v) && String(v).trim()));
}

export function normalizeReportLayout(v: unknown): ReportLayoutChoice {
  return v === "none" || (REPORT_LAYOUTS as readonly string[]).includes(String(v)) ? (v as ReportLayoutChoice) : "stacked";
}

const ICON = {
  loading: "M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  quantity: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8",
  payment: "M3 6h18v13H3zM3 10h18M7 15h4",
  final: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
};

export const REPORT_BLOCK_CSS = `
  .brx { font: 9pt/1.45 Arial, "Noto Naskh Arabic", "Jameel Noori Nastaleeq", sans-serif; color: #0f1e3d; }
  .brx .card { border: 1.5px solid #c9a227; border-radius: 2mm; overflow: hidden; background: #fff; break-inside: avoid; page-break-inside: avoid; }
  .brx .ch { display: flex; align-items: center; gap: 2mm; background: #0b2a5c; color: #fff; padding: 1.6mm 3mm; font: 800 9.5pt Arial; }
  .brx .ch .no { background: #f5d77a; color: #0b2a5c; border-radius: 1mm; padding: .4mm 2.2mm; font-size: 8pt; }
  .brx .ch svg { width: 4.5mm; height: 4.5mm; fill: none; stroke: #f5d77a; stroke-width: 2; flex: none; }
  .brx .cb { padding: 2.2mm 3mm; }
  .brx h5 { margin: 0 0 1.5mm; font: 800 9pt Arial; color: #0b2a5c; border-bottom: 1px solid #f1e3b0; padding-bottom: 1mm; }
  .brx p { margin: 0 0 1.2mm; }
  .brx ol { list-style: none; margin: 0; padding: 0; }
  .brx li { display: grid; grid-template-columns: 6mm 1fr; gap: 1.5mm; margin: 0 0 1.2mm; align-items: start; }
  .brx li .n { width: 5mm; height: 5mm; border-radius: 99px; background: #c9a227; color: #fff; display: inline-flex; align-items: center; justify-content: center; font: 800 7.5pt Arial; margin-top: .3mm; }
  .brx.stacked { display: flex; flex-direction: column; gap: 2.5mm; }
  .brx.columns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2.5mm; align-items: start; font-size: 8pt; }
  .brx.columns .card.final { grid-column: 1 / -1; }
  .brx.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2.5mm; align-items: start; font-size: 8.5pt; }
  .brx.timeline { position: relative; padding-inline-start: 9mm; display: flex; flex-direction: column; gap: 3mm; }
  .brx.timeline::before { content: ""; position: absolute; inset-inline-start: 3.5mm; top: 2mm; bottom: 2mm; width: 1mm; background: linear-gradient(#0b2a5c, #c9a227); border-radius: 1mm; }
  .brx.timeline .card { position: relative; border-color: #cbd5e1; overflow: visible; }
  .brx.timeline .card .ch { border-radius: 2mm 2mm 0 0; }
  .brx.timeline .card::before { content: attr(data-step); position: absolute; inset-inline-start: -8.6mm; top: 1.2mm; width: 6.5mm; height: 6.5mm; border-radius: 99px; background: #c9a227; color: #fff; display: flex; align-items: center; justify-content: center; font: 900 8pt Arial; border: 2px solid #fff; box-shadow: 0 0 0 1px #c9a227; }
  .brx.timeline .ch { background: #f8fafc; color: #0b2a5c; border-bottom: 1.5px solid #c9a227; }
  .brx.timeline .ch svg { stroke: #c9a227; }
  .brx-page { page-break-before: always; break-before: page; }
  @media print { .brx-page { margin: 0 !important; box-shadow: none !important; } }
  .brx-page .brx-hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #c9a227; padding-bottom: 2mm; margin-bottom: 3mm; font: 9pt Arial; }
  .brx-page .brx-hd b { font: 900 14pt Arial; color: #0b2a5c; }
`;

export function renderReportsBlock(rep: Reports, layout: ReportLayout, lang: SupportedLanguage): string {
  const L = (k: string, fb: string) => esc(tUi(lang, `brx.${k}` as never, fb));
  const items = ([
    ["loading", L("loading", "Loading report"), rep.loading],
    ["quantity", L("goods", "Goods report"), rep.quantity],
    ["payment", L("payment", "Payment report"), rep.payment],
    ["final", L("final", "Final contract report"), rep.final],
  ] as const).filter(([, , text]) => isReal(text) && String(text).trim());
  const cards = items.map(([key, title, text], i) => `<section class="card ${key}" data-step="${i + 1}">
      <div class="ch"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[key]}"/></svg><span class="no">${i + 1}</span>${title}</div>
      <div class="cb">${formatReportText(String(text))}</div></section>`).join("");
  return `<div class="brx ${layout}" data-testid="booking-reports" data-layout="${layout}">${cards}</div>`;
}

/**
 * Adds the reports to a finished document: an extra sheet before </body> with the reports in the chosen layout.
 * Not for a bilty or a bill with no report text; the contract only when a non-stacked layout is chosen.
 */
export function withReportsAnnex(html: string, input: TradeDocumentInput): string {
  const layout = normalizeReportLayout(input.reportsLayout);
  // the contract shows them inside its own steps (stacked); only another layout gives it the extra sheet
  if (layout === "none" || (input.docType === "contract" && layout === "stacked") || !hasReports(input.bookingReports)) return html;
  const lang = (input.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const title = esc(tUi(lang, "brx.title" as never, "Booking reports"));
  const ref = [input.referenceNos?.contract, input.docNo].filter(isReal).map((v) => esc(String(v))).join(" · ");
  const sheet = `<div class="page brx-page" dir="${isRtl ? "rtl" : "ltr"}" style="width:${input.orientation === "landscape" ? "297mm" : "210mm"};margin:14px auto;padding:10mm 11mm;box-sizing:border-box;background:#fff;height:auto;min-height:0;box-shadow:0 8px 24px #0003">
    <div class="brx-hd"><b>${title}</b><span dir="ltr">${ref}</span></div>
    ${renderReportsBlock(input.bookingReports!, layout, lang)}</div>`;
  const css = `<style data-booking-reports>${REPORT_BLOCK_CSS}</style>`;
  const withCss = html.includes("</head>") ? html.replace("</head>", css + "</head>") : css + html;
  const at = withCss.lastIndexOf("</body>");
  return at >= 0 ? withCss.slice(0, at) + sheet + withCss.slice(at) : withCss + sheet;
}

// ── Settings → "Lines": each report can be ticked off on every document and layout (owner 31-Dec-2026) ──

const REPORT_KEYS = [["loading", "loading", "Loading report"], ["quantity", "goods", "Goods report"], ["payment", "payment", "Payment report"], ["final", "final", "Final contract report"]] as const;

/** The heading of each report in the document language, as it stands on the paper and in Settings. */
export function reportLineTitles(lang: SupportedLanguage): Array<[keyof Reports, string]> {
  return REPORT_KEYS.map(([key, word, fb]) => [key, tUi(lang, `brx.${word}` as never, fb)]);
}

/** The document without the reports the user ticked off (Settings → Lines). */
export function withoutHiddenReports(input: TradeDocumentInput, hideLines: string[] | undefined): TradeDocumentInput {
  if (!hideLines?.length || !input.bookingReports) return input;
  const lang = (input.lang || "en") as SupportedLanguage;
  const off = new Set(reportLineTitles(lang).filter(([, title]) => hideLines.some((h) => sameHeading(h, title))).map(([key]) => key));
  if (!off.size) return input;
  const kept = Object.fromEntries(Object.entries(input.bookingReports).filter(([key]) => !off.has(key as keyof Reports))) as Reports;
  return { ...input, bookingReports: kept };
}

/**
 * Names extra lines (the reports, the totals of a hand-made layout) in the paper's "erp-parts" note, so Settings offers a
 * tick for each. A paper without the note gets one.
 */
export function withSettingLines(html: string, lines: string[]): string {
  const extra = [...new Set(lines.filter((l) => isReal(l) && String(l).trim()))];
  if (!extra.length) return html;
  const m = /<meta name="erp-parts" content="([^"]*)">/.exec(html);
  let parts: { parts: Array<{ id: string; label?: string }>; lines: string[] } = { parts: [], lines: [] };
  if (m) { try { parts = JSON.parse(decodeURIComponent(m[1])); } catch { /* unreadable note: rebuilt below */ } }
  const merged = { ...parts, lines: [...(parts.lines ?? []), ...extra.filter((l) => !(parts.lines ?? []).some((x) => sameHeading(x, l)))] };
  const tag = `<meta name="erp-parts" content="${encodeURIComponent(JSON.stringify(merged))}">`;
  if (m) return html.replace(m[0], tag);
  return html.includes("<head>") ? html.replace("<head>", `<head>${tag}`) : /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${tag}`) : tag + html;
}

/** The report headings present on this document (only reports that have text). */
export function presentReportTitles(input: TradeDocumentInput): string[] {
  const rep = input.bookingReports;
  if (!rep) return [];
  return reportLineTitles((input.lang || "en") as SupportedLanguage).filter(([key]) => isReal(rep[key]) && String(rep[key]).trim()).map(([, title]) => title);
}
