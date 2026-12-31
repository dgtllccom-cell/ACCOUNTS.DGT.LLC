/**
 * One design for each ERP form. The finished document (bill, ledger, booking, voucher...) is laid out again on the chosen
 * paper in the chosen design. Only looks change: every word and figure in the document stays exactly as the form made it.
 */
import { PAGE_COLOURS, PRINT_DESIGNS, findDesign, isHexColour, textOn, tintOf } from "./designs";
import { CUSTOM_PAPER, PAPERS, sheetSize } from "./paper";
import { sameHeading } from "@/lib/i18n/print-documents";
import type { DocumentParts, PrintDocument, PrintOrientation } from "./types";

export const ORIGINAL_DESIGN = "original";
/** The look of purchase and sales documents until one is chosen: they have no look of their own. */
export const OFFICE_DEFAULT_DESIGN = "classic";

/** What each paper of a purchase, sale or loading looks like until a design is chosen for it (owner's own papers, 17-Dec-2026). */
const OFFICE_DESIGNS: Record<string, string> = {
  tax_invoice: "ruled", contract: "navy-gold", purchase_contract: "navy-gold", sales_contract: "navy-gold",
  ...Object.fromEntries(["commercial_invoice", "proforma_invoice", "import_invoice", "export_invoice", "packing_list", "invoice_packing_list", "purchase_invoice", "sales_invoice", "purchase_order"].map((id) => [id, "sky"])),
};
export const officeDesignOf = (formKey?: string | null): string => (formKey?.startsWith("invoice|") && OFFICE_DESIGNS[formKey.slice(8)]) || OFFICE_DEFAULT_DESIGN;

export type FormDesign = {
  design: string;
  /** undefined = the direction the form itself asks for */
  orientation?: PrintOrientation;
  paper: string;
  customWidthMm?: number;
  customHeightMm?: number;
  accent?: string;
  /** the colour of the sheet; undefined = the design's own */
  pageColour?: string;
  textSize: number;
  marginMm: number;
  watermark?: string;
  /** false = the design's own table lines; otherwise every row and column of a list has a line (owner 25-Dec-2026) */
  gridLines?: boolean;
  /** headings of table columns left out of the print */
  hideColumns?: string[];
  /** headings of empty columns added at the end of the main table */
  addColumns?: string[];
  /** parts of an office document left out of the print (PRINT_PARTS) */
  hideParts?: string[];
  /** headings of single lines of the details box, and of extra tables, left out of the print */
  hideLines?: string[];
};

/** Parts the user may leave out, in the order they stand on the paper. The company's name and the heading always print. */
export const PRINT_PARTS = ["logo", "contact", "tax_no", "number", "date", "party_1", "party_2", "party_3", "details", "goods", "totals", "words", "qr", "bank", "terms", "notes", "signatures", "stamp"] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

/** What a finished document has in it: only this is offered, so a truck receipt does not ask about a bank it never prints. */
export function partsOf(doc: PrintDocument): DocumentParts {
  const c = doc.company;
  const has: Record<PrintPart, unknown> = {
    logo: c.logoUrl, contact: c.address || c.phone || c.email || c.website, tax_no: c.taxNumber, number: doc.number, date: doc.date,
    party_1: doc.parties?.[0], party_2: doc.parties?.[1], party_3: doc.parties?.[2], details: doc.fields?.length, goods: doc.columns?.length, totals: doc.totals?.length,
    words: doc.amountWords, qr: doc.qrSvg, bank: doc.bank?.length, terms: doc.terms?.length, notes: doc.notes, signatures: doc.signatures?.length, stamp: c.stampUrl,
  };
  const role = (p: PrintPart) => (p.startsWith("party_") ? doc.parties?.[Number(p.slice(6)) - 1]?.role : undefined);
  return {
    parts: PRINT_PARTS.filter((p) => has[p]).map((id) => ({ id, ...(role(id) ? { label: role(id) } : {}) })),
    // every line of the totals box too (exchange rate, total in the final currency ...), so each can be ticked off
    lines: [...new Set([...(doc.fields ?? []).map((f) => f.label), ...(doc.sections ?? []).map((x) => x.title), ...(doc.totals ?? []).map((x) => x.label)])],
  };
}

export function leaveOutParts(doc: PrintDocument, design: Pick<FormDesign, "hideParts" | "hideLines">): PrintDocument {
  const made = partsOf(doc);
  const off = (p: PrintPart) => !!design.hideParts?.includes(p);
  const line = (label: string) => !design.hideLines?.some((h) => sameHeading(h, label));
  return {
    ...doc, made,
    company: { ...doc.company, ...(off("logo") ? { logoUrl: null } : {}), ...(off("stamp") ? { stampUrl: null } : {}), ...(off("contact") ? { address: null, phone: null, email: null, website: null } : {}), ...(off("tax_no") ? { taxNumber: null } : {}) },
    ...(off("number") ? { number: null } : {}), ...(off("date") ? { date: null } : {}),
    parties: doc.parties?.filter((_p, i) => !off(`party_${i + 1}` as PrintPart)),
    fields: off("details") ? [] : doc.fields?.filter((f) => line(f.label)), sections: doc.sections?.filter((x) => line(x.title)),
    ...(off("goods") ? { columns: [], rows: [], foot: undefined } : {}), ...(off("totals") ? { totals: [] } : { totals: doc.totals?.filter((x) => line(x.label)) }),
    ...(off("words") ? { amountWords: null } : {}), ...(off("qr") ? { qrSvg: null } : {}), ...(off("bank") ? { bank: [] } : {}),
    ...(off("terms") ? { terms: [] } : {}), ...(off("notes") ? { notes: null } : {}), ...(off("signatures") ? { signatures: [] } : {}),
  };
}

/** The choices a print carries with it (written by renderFlowDocument). */
export function readParts(html: string): DocumentParts | null {
  const m = /<meta name="erp-parts" content="([^"]*)">/.exec(html);
  try { return m ? (JSON.parse(decodeURIComponent(m[1])) as DocumentParts) : null; } catch { return null; }
}

export const MAX_ADDED_COLUMNS = 4;
export const DEFAULT_FORM_DESIGN: FormDesign = { design: ORIGINAL_DESIGN, paper: "a4", textSize: 100, marginMm: 8 };

/** Papers a full form can be printed on (no labels, cards or till rolls). */
export const FORM_PAPERS = PAPERS.filter((p) => p.group === "iso" || p.group === "us");

const within = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return value !== null && value !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Accepts only what this version knows; anything else falls back to the form's own design. */
export function cleanFormDesign(value: unknown): FormDesign | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const paper = v.paper === CUSTOM_PAPER || FORM_PAPERS.some((p) => p.id === v.paper) ? String(v.paper) : "a4";
  const out: FormDesign = {
    design: PRINT_DESIGNS.some((d) => d.id === v.design) ? String(v.design) : ORIGINAL_DESIGN,
    paper, textSize: Math.round(within(v.textSize, 70, 140, 100)), marginMm: Math.round(within(v.marginMm, 3, 30, 8)),
  };
  if (v.orientation === "portrait" || v.orientation === "landscape") out.orientation = v.orientation;
  if (paper === CUSTOM_PAPER) { out.customWidthMm = within(v.customWidthMm, 90, 1200, 210); out.customHeightMm = within(v.customHeightMm, 90, 1200, 297); }
  if (isHexColour(v.accent)) out.accent = v.accent;
  if (PAGE_COLOURS.some((c) => c === v.pageColour)) out.pageColour = String(v.pageColour);
  if (typeof v.watermark === "string" && v.watermark.trim()) out.watermark = v.watermark.trim().slice(0, 40);
  const list = (x: unknown, max: number, length: number) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, length)))].slice(0, max) : []);
  const hide = list(v.hideColumns, 60, 80), add = list(v.addColumns, MAX_ADDED_COLUMNS, 40);
  if (hide.length) out.hideColumns = hide;
  if (add.length) out.addColumns = add;
  const parts = PRINT_PARTS.filter((p) => Array.isArray(v.hideParts) && v.hideParts.includes(p));
  if (parts.length) out.hideParts = parts;
  const lines = list(v.hideLines, 60, 80);
  if (lines.length) out.hideLines = lines;
  return out;
}

/** The title without the bill number, party or date that follows it. */
export const formNameOf = (title?: string | null): string => (title ?? "").split(/\s+(?:—|–|-|·|:|#)\s+/)[0].trim();

/**
 * The name a design is kept under. The same form gets the same key for every bill, so numbers, ids and dates are left out:
 * /dashboard/sales/booking/8f0c.../view with "Sales Invoice - SB-1042" is always "sales/booking/view|sales-invoice".
 */
export function formKeyOf(input: { pathname?: string | null; title?: string | null; templateKey?: string | null; documentKind?: string | null }): string {
  const path = (input.pathname ?? "").split("?")[0].split("/").filter((part) => part && part !== "dashboard" && !/\d/.test(part)).join("/");
  const name = input.templateKey || formNameOf(input.title).toLowerCase().split(/[\s_/]+/).filter((word) => !/\d/.test(word)).join("-");
  return `${path || "home"}|${input.documentKind ? `${input.documentKind}:` : ""}${name || "document"}`.slice(0, 160);
}

/** Documents whose page layout is fixed by rule keep it: two-page legal forms, half-page vouchers, linked payment statements. */
export function canChangeDesign(html: string): boolean {
  return !/<html\b[^>]*\b(data-erp-fixed-a4-pages|data-erp-linked-payment-statement|data-voucher-portrait)=/i.test(html.slice(0, 2000));
}

/** True when the document must be laid out again on our sheets instead of the form's own. */
export function isRedesigned(d: FormDesign): boolean {
  return d.design !== ORIGINAL_DESIGN || d.paper !== "a4" || d.textSize !== 100 || d.marginMm !== DEFAULT_FORM_DESIGN.marginMm || !!d.watermark || !!d.pageColour || !!d.hideColumns?.length || !!d.addColumns?.length;
}

export const formSheetMm = (d: FormDesign, orientation: PrintOrientation) => {
  const { w, h } = sheetSize({ paper: d.paper, orientation, customWidthMm: d.customWidthMm, customHeightMm: d.customHeightMm });
  return { w, h };
};

type TableLook = "solid" | "tint" | "line" | "grid";
const TABLES: Record<string, TableLook> = { modern: "solid", "black-gold": "solid", boxed: "grid", strip: "tint", corporate: "tint", compact: "tint", classic: "line", minimal: "line", elegant: "line", "ink-saver": "line", royal: "solid", emerald: "solid", sunrise: "solid", violet: "solid", ocean: "solid", ruby: "solid" };

function edgeCss(d: FormDesign): string {
  const design = findDesign(d.design);
  const gold = design.id === "black-gold";
  const accent = isHexColour(d.accent) ? d.accent : design.accent;
  const head = gold && !d.accent ? "#211d1a" : accent;
  return {
    band: `.erp-pages>.erp-page::before{content:"";position:absolute;inset:0 0 auto 0;height:4mm;background:${head};${gold ? "border-bottom:1mm solid #d9a441;" : ""}z-index:1}`,
    strip: `.erp-pages>.erp-page::before{content:"";position:absolute;inset-block:0;inset-inline-start:0;width:4mm;background:${accent};z-index:1}`,
    boxed: `.erp-pages>.erp-page::before{content:"";position:absolute;inset:3mm;border:.5mm solid ${accent};pointer-events:none;z-index:1}`,
    center: `.erp-pages>.erp-page::before{content:"";position:absolute;inset:3mm;border:.25mm solid ${accent};outline:.25mm solid ${accent};outline-offset:-1.2mm;pointer-events:none;z-index:1}`,
    split: design.id === "modern" ? `.erp-pages>.erp-page::before{content:"";position:absolute;inset:0 0 auto 0;height:1.6mm;background:${accent};z-index:1}` : "",
  }[design.head];
}

const watermarkCss = (d: FormDesign) => (d.watermark ? `.erp-pages>.erp-page::after{content:"${d.watermark.replace(/["\\\n<>]/g, "")}";position:absolute;inset:0;display:grid;place-items:center;font:700 22mm/1.2 'Noto Naskh Arabic',Arial,sans-serif;color:#111827;opacity:.08;transform:rotate(-30deg);pointer-events:none;z-index:2;text-align:center}` : "");

/** The sheet's colour: the one chosen, else the design's own. White needs no rule. */
export const pageColourOf = (d: FormDesign): string => d.pageColour ?? (d.design === ORIGINAL_DESIGN ? "" : findDesign(d.design).page ?? "");
const pageCss = (d: FormDesign) => { const c = pageColourOf(d); return c && c !== "#ffffff" ? `:root:root:root .erp-pages>.erp-page{background-color:${c}!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}:root:root:root .erp-pages :is(.erp-page-inner,.erp-page-body){background-color:transparent!important}` : ""; };

/** What a design draws on every sheet around the content, for documents that are already made in that design. */
export const frameCss = (d: FormDesign): string => edgeCss(d) + pageCss(d) + watermarkCss(d);

function designCss(d: FormDesign): string {
  const design = findDesign(d.design);
  const gold = design.id === "black-gold";
  const accent = isHexColour(d.accent) ? d.accent : design.accent;
  const head = gold && !d.accent ? "#211d1a" : accent;
  const on = textOn(head), tint = tintOf(accent);
  // an id inside :is() lets these rules win over a form's own "#__frag th" rules
  const r = ":is(#__erp_design, #__frag, body)";
  // only real lists of rows; a table that just holds a form's boxes keeps its own lines
  const t = `${r} table:not([role='presentation']):is(:has(> thead), :has(> tbody:first-child > tr:first-child > th):not(:has(> tbody:first-child > tr:first-child > td)))`;
  const look = TABLES[design.id] ?? "line";
  const th = `${t} :is(thead th, thead td, tbody:first-child > tr:first-child > th)`;
  const tables = {
    solid: `${th}{background:${head}!important;color:${on}!important;border-color:${head}!important}${th} *{color:${on}!important}${t} tbody tr:nth-child(even)>td{background:${tint}!important}`,
    tint: `${th}{background:${tint}!important;color:${accent}!important;border-bottom:2px solid ${accent}!important}${th} *{color:${accent}!important}`,
    line: `${th}{background:transparent!important;color:${accent}!important;border-inline:0!important;border-top:1.5px solid ${accent}!important;border-bottom:1.5px solid ${accent}!important}${th} *{color:${accent}!important}${t} tbody td{background:transparent!important;border-inline:0!important;border-top:0!important;border-bottom:1px solid #cfd4da!important}`,
    grid: `${t}{border:1.5px solid ${accent}!important}${t} :is(th,td){border:1px solid #6b7280!important}${th}{background:#eef0f2!important;color:#111827!important}`,
  }[look];
  // lines on every row and column (on unless the user turns them off), so a wide list reads straight across
  const lines = d.gridLines === false ? "" : `${t}{border:1px solid #475569!important}${t} :is(th,td){border:1px solid #94a3b8!important}${th}{border:1px solid #94a3b8!important}${t} tbody td{border:1px solid #94a3b8!important}`;
  const titles = `${r} [data-erp-title]{color:${design.id === "ink-saver" ? "#000" : accent}!important}`;
  const extra = design.id === "compact" ? `${t} :is(th,td){padding-block:1.5px!important;line-height:1.25!important}` : design.id === "ink-saver" ? ".erp-page-inner{filter:grayscale(1)}" : "";
  return tables + lines + titles + edgeCss(d) + extra;
}

/** The smallest margin at which a design's edge decoration stays clear of the text. */
export function designMargin(d: FormDesign): number {
  const head = d.design === ORIGINAL_DESIGN ? "split" : findDesign(d.design).head;
  return Math.max(d.marginMm, head === "split" ? 3 : 8);
}

const TITLES = "h1, .report-title-text, .brand-name, .doc-title, .title";
const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);

/** Marks the headings that may take the design's colour: not those standing on a coloured band of the form itself. */
export function markTitles(doc: Document): void {
  const view = doc.defaultView;
  if (!view) return;
  doc.querySelectorAll<HTMLElement>(TITLES).forEach((title) => {
    for (let el: HTMLElement | null = title; el; el = el.parentElement) {
      const style = view.getComputedStyle(el);
      if (style.backgroundImage !== "none") return;
      const [red = 255, green = 255, blue = 255, alpha = 1] = rgb(style.backgroundColor);
      if (alpha < 0.1) continue;
      if (Math.min(red, green, blue) < 200) return;
      break;
    }
    title.setAttribute("data-erp-title", "");
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The same document, marked for our page splitter and dressed in the chosen design. */
export function applyFormDesign(html: string, d: FormDesign): string {
  if (!html || !isRedesigned(d) || !canChangeDesign(html)) return html;
  const css = `
.sheet,.wrap,.sheet-scalable-viewport,.a4-page,.print-page,.page{width:auto!important;max-width:none!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;border-radius:0!important;overflow:visible!important;transform:none!important}
.sheet,.wrap,.sheet-scalable-viewport{display:block!important}
.no-print-toolbar,.screen-only{display:none!important}
html,body{background:#fff!important;min-height:0!important;height:auto!important}body{display:block!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${d.design === ORIGINAL_DESIGN ? "" : designCss(d)}
${pageCss(d)}${watermarkCss(d)}`;
  const style = `<style data-erp-form-design="${esc(d.design)}">${css}</style>`;
  const marked = html
    .replace(/<html\b([^>]*)>/i, (_m, attrs: string) => `<html${attrs.replace(/\sdata-erp-paginate=(["'])[^"']*\1/i, "")} data-erp-paginate="true">`);
  return /<\/head>/i.test(marked) ? marked.replace(/<\/head>/i, () => `${style}</head>`) : marked + style;
}

/** The design every form uses until it gets its own. */
export const ALL_FORMS = "*";
export const FORM_DESIGNS_SETTING = "print_form_designs";
export type FormDesigns = Record<string, FormDesign>;

export function cleanFormDesigns(value: unknown): FormDesigns {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, 1000).flatMap(([key, v]) => { const d = key && key.length <= 160 ? cleanFormDesign(v) : null; return d ? [[key, d]] : []; }));
}

export const findFormDesign = (designs: FormDesigns, key: string): FormDesign | null => (Object.hasOwn(designs, key) ? designs[key] : null);
