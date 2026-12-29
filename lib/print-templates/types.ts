/** Print templates: one engine for every document, paper size, direction and design. Pure types, no React. */

export type PrintLang = "en" | "ur" | "ar" | "fa" | "ps";
export type PrintOrientation = "portrait" | "landscape";

/** How a document is laid out. The document kind picks the family; the design only changes how it looks. */
export type PrintFamily = "trade" | "letter" | "voucher" | "report" | "form" | "certificate" | "label" | "receipt" | "card";

export type PrintAlign = "start" | "center" | "end";

export type PrintColumn = { key: string; label: string; align?: PrintAlign; /** share of the table width, any number */ width?: number };

export type PrintField = { label: string; value: string };

export type PrintCompany = {
  name: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  taxNumber?: string | null;
  /** the country's own word for it, such as TRN */
  taxLabel?: string | null;
  logoUrl?: string | null;
  stampUrl?: string | null;
};

/**
 * The finished content of one document. Every figure is already formatted text: the print engine never
 * calculates, rounds or changes an amount, so the print always equals the ERP record.
 */
export type PrintDocument = {
  kind: string;
  title?: string;
  number?: string | null;
  date?: string | null;
  company: PrintCompany;
  parties?: Array<{ role: string; lines: string[] }>;
  fields?: PrintField[];
  columns?: PrintColumn[];
  rows?: Array<Record<string, string>>;
  /** a last row of sums under the table */
  foot?: Record<string, string>;
  totals?: Array<PrintField & { strong?: boolean }>;
  /** more tables under the main one, each with its own heading (payments, loadings, ledger posting) */
  sections?: Array<{ title: string; columns: PrintColumn[]; rows: Array<Record<string, string>>; foot?: Record<string, string>; /** said when there are no rows */ empty?: string; /** a line under the table */ note?: string }>;
  amount?: string | null;
  amountWords?: string | null;
  paragraphs?: string[];
  terms?: string[];
  bank?: PrintField[];
  notes?: { label: string; text: string } | null;
  /** the message to the customer, ready to print (lib/reports/customer-message.ts) */
  customerMessage?: string;
  signatures?: string[];
  /** a small last line, such as "computer generated" */
  closing?: string | null;
  /** Finished SVG from the ERP's own QR and barcode generators. Anything that is not a plain SVG is dropped. */
  qrSvg?: string | null;
  barcodeSvg?: string | null;
  barcodeText?: string | null;
  /** what this document is made of, before anything was left out: the choices offered to the user */
  made?: DocumentParts;
};

export type DocumentParts = { parts: Array<{ id: string; /** the document's own word, when it has one */ label?: string }>; /** headings of the details box and of the extra tables */ lines: string[] };

export type PrintOptions = {
  paper: string;
  /** used only when paper is "custom" */
  customWidthMm?: number;
  customHeightMm?: number;
  orientation: PrintOrientation;
  design: string;
  /** #rrggbb; empty = the design's own colour */
  accent?: string;
  /** #rrggbb; empty = the design's own sheet colour */
  pageColour?: string;
  lang: PrintLang;
  marginMm: number;
  /** 80 to 130, per cent */
  textSize: number;
  /** how many copies of a label sit on one sheet */
  perSheet: number;
  showHeader: boolean;
  showLogo: boolean;
  showStamp: boolean;
  showQr: boolean;
  showSignatures: boolean;
  showPageNumbers: boolean;
  showCutMarks: boolean;
  watermark?: string;
  /** table columns left out, by key */
  hideColumns?: string[];
  /** headings of extra columns, empty unless written */
  addColumns?: string[];
};
