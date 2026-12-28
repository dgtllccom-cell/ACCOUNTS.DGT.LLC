"use client";

import { printStore } from "@/lib/store/print-store";
import { SLIM_PAGE_MARGIN_MM, SLIM_PRINT_FONT, SLIM_PRINT_RTL_FONT, slimCellFontPt } from "@/lib/reports/slim-print-css";
import { getUiDictionaries } from "@/lib/i18n/ui";

/**
 * Safe replacement for the `document.body.innerHTML = fragment; window.print();
 * … ; window.location.reload()` anti-pattern.
 *
 * Takes an already-rendered on-screen block, strips every interactive / screen-only
 * control from a CLONE of it, forces a light print theme, wraps it in a minimal
 * self-contained A4 document and hands it to the shared `PdfPreviewModal`
 * (iframe — no body swap, no reload; the modal's Print / Save-as-PDF / orientation
 * / Email / WhatsApp actions all work).
 *
 * The output must read as a *document*, never as a screenshot of the app: no
 * buttons, inputs, dropdowns, filter tabs, search boxes, pagination, row-action
 * columns, or floating widgets.
 */
export function printDomFragmentViaModal(
  elementId: string | HTMLElement,
  title: string,
  opts: {
    lang?: string;
    orientation?: "portrait" | "landscape";
    /** print what was typed in an entry form, not only its labels */ keepValues?: boolean;
    /** a page print whose heading lives in the (stripped) top bar: put the title on the paper when no h1/h2 is left */ ensureHeading?: boolean;
  } = {},
): boolean {
  if (typeof document === "undefined") return false;
  const el = typeof elementId === "string" ? document.getElementById(elementId) : elementId;
  if (!el) return false;

  const clone = el.cloneNode(true) as HTMLElement;
  if (opts.keepValues) writeFormValues(el, clone);
  // Row-action columns go first, while their buttons are still there to recognise them and before any
  // element-level strip removes a marked header (or body cell) on its own and shifts the other columns.
  // Language-independent: marked columns, translated "Actions" headers (all 5 languages), icon-only button columns.
  clone.querySelectorAll("table").forEach((table) => removeActionColumns(table as HTMLTableElement));
  // Tailwind's print classes mean the same here as on paper.
  clone.querySelectorAll<HTMLElement>("[class~='print:hidden']").forEach((node) => node.remove());
  clone.querySelectorAll<HTMLElement>("[class~='hidden'][class~='print:block']").forEach((node) => node.classList.remove("hidden"));
  // Reveal explicitly marked report content in the printable copy only.
  clone.querySelectorAll<HTMLElement>("[hidden][data-print-only]").forEach((node) => {
    node.removeAttribute("hidden");
    node.style.removeProperty("display");
  });

  // ── 0) A button that carries document data (a bill no. you click to open the bill) prints as its text ──────
  clone.querySelectorAll<HTMLElement>("[data-print-text]").forEach((b) => {
    const span = document.createElement("span");
    span.textContent = b.textContent || "";
    span.className = "font-bold";
    b.replaceWith(span);
  });

  // ── 1) Remove application chrome + interactive controls ────────────────────
  const STRIP = [
    // app chrome
    "[data-erp-page-actions]", "[data-print-exclude]", "[data-print-hide]", ".no-print", ".no-print-toolbar",
    ".screen-only", ".erp-no-print",
    "nav", "[role='navigation']", "#erp-page-actions-slot", "#erp-page-title-slot",
    "[data-dgt-connect]", "[data-radix-popper-content-wrapper]", "[data-floating-widget]",
    "[data-sonner-toaster]", "script", "style[data-emotion]",
    // interactive controls — never meaningful in a printed document
    "button", "input", "select", "textarea", "[contenteditable='true']",
    "[role='tab']", "[role='tablist']", "[role='search']", "[role='combobox']",
    "[role='menu']", "[role='menubar']", "[role='toolbar']", "[role='slider']",
    "[type='search']",
    // common class-name signatures for filter bars / search / pagination / actions
    ".pagination", "[aria-label*='pagination' i]", "[class*='paginat' i]",
    "[class*='filter-bar' i]", "[class*='toolbar' i]", "[data-search-filter]",
    "[data-table-actions]", "[data-row-actions]", "[data-scope-bar]", "[data-quick-access]",
  ];
  for (const sel of STRIP) {
    try {
      clone.querySelectorAll(sel).forEach((n) => n.remove());
    } catch {
      /* selector unsupported in this engine — skip it */
    }
  }

  // ── 1b) Remove screen-only widgets identified by their heading text ────────
  //   "Quick Access" / "Quick Actions" launcher cards and interactive scope /
  //   filter pill bars are navigation, not report content.
  const NAV_HEADINGS = /^\s*(quick access|quick actions|quick links|fast (branch )?operations|common (logistics )?workflows)\s*$/i;
  clone.querySelectorAll("h1,h2,h3,h4,h5,h6,[class*='uppercase']").forEach((h) => {
    if (!NAV_HEADINGS.test(h.textContent || "")) return;
    const card = h.closest("section,article,div");
    (card && card !== clone ? card : h).remove();
  });
  // Screen-only readiness / status pills ("Ready", "Beta", "New", "Coming soon")
  // on navigation launchers are not report content.
  clone.querySelectorAll("span,[class*='badge' i],[class*='pill' i]").forEach((n) => {
    if (n.children.length === 0 && /^\s*(ready|beta|new|soon|coming soon|wip)\s*$/i.test(n.textContent || "")) {
      n.remove();
    }
  });
  // Scope / filter pill rows: a container whose visible text is only a run of
  // "Word (CODE)" chips or whose label reads "… SCOPE:" / "… FILTERS".
  clone.querySelectorAll("div,section,ul").forEach((n) => {
    const txt = (n.textContent || "").replace(/\s+/g, " ").trim();
    if (!txt || txt.length > 600) return;
    if (/\b(country|city|branch|directory)\s*(scope|filters?)\s*:?/i.test(txt) &&
        (n.querySelectorAll("button,a").length >= 3 || /\([A-Z]{2,4}\)/.test(txt))) {
      n.remove();
    }
  });
  // Empty chart frames (axes + "No data" message) are noise in a printed report —
  // drop the whole chart card when it has no plotted data.
  clone.querySelectorAll("svg,canvas,[class*='recharts' i],[class*='chart' i]").forEach((g) => {
    const box = g.closest("div,section,article") || g;
    const t = (box.textContent || "").toLowerCase();
    if (/no (records?|data|results?)\b|no data available/.test(t) && t.replace(/no (records?|data|results?)[^a-z]*(found|available)?/gi, "").trim().length < 40) {
      (box !== clone ? box : g).remove();
    }
  });

  // ── 2) "Actions" columns were dropped right after cloning (see removeActionColumns) ──

  // ── 3) Collapse now-empty wrappers left behind by the strip pass ───────────
  for (let pass = 0; pass < 3; pass++) {
    clone.querySelectorAll("div, section, span, form, li, ul, header").forEach((n) => {
      if (!n.textContent?.trim() && n.children.length === 0 && !n.querySelector("img,svg,hr,table")) {
        n.remove();
      }
    });
  }

  if (!clone.innerHTML.replace(/<[^>]+>/g, "").trim()) return false;
  if (opts.ensureHeading && title.trim() && !clone.querySelector("h1, h2")) {
    const h = document.createElement("h1");
    h.textContent = title.trim();
    h.setAttribute("data-print-title", "true");
    h.style.cssText = "margin:0 0 4pt;font-weight:800";
    clone.insertBefore(h, clone.firstChild);
  }
  // a code drawn on the screen becomes the link to this paper
  clone.querySelectorAll<SVGElement>("svg[aria-label^='QR code']").forEach((n) => { n.setAttribute("data-document-qr", String(Math.max(76, Math.min(200, Math.round(Number(n.getAttribute("width")) || 100))))); n.innerHTML = ""; });
  // a serial, bill or lot number is never broken over two lines
  clone.querySelectorAll<HTMLElement>("td, td *").forEach((n) => { if (!n.children.length && /^(?=.*\d)[A-Z0-9][A-Z0-9/().#-]{4,21}$/.test((n.textContent || "").trim())) n.style.whiteSpace = "nowrap"; });
  const inner = clone.innerHTML;

  const lang = opts.lang || (typeof document !== "undefined" ? document.documentElement.lang : "en") || "en";
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  // A wide data table (7+ columns) does not fit A4 portrait — default to landscape
  // so columns are not clipped (the modal still lets the user flip it back).
  const widestTableCols = Math.max(0, ...Array.from(clone.querySelectorAll("table")).map((t) => logicalColumnCount(t as HTMLTableElement)));
  const orientation = opts.orientation || (widestTableCols >= 7 ? "landscape" : "portrait");
  // Slim A4 standard (lib/reports/slim-print-css.ts): narrow face, compact cells, thin full grid.
  const cellPt = slimCellFontPt(widestTableCols);
  const m = SLIM_PAGE_MARGIN_MM;

  // Pull the page's stylesheets so Tailwind utility classes still resolve, but
  // override them below to guarantee a light, ink-friendly document.
  const styleLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .filter((n) => !n.hasAttribute("data-emotion"))
    .map((n) => n.outerHTML)
    .join("\n");

  const html = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}" data-erp-paginate="true">
<head>
<meta charset="utf-8" />
<title>${title.replace(/[<>&"]/g, "")}</title>
${styleLinks}
<style>
  @page { size: A4 ${orientation}; margin: ${m.top}mm ${m.side}mm ${m.bottom}mm ${m.side}mm; }
  :root { color-scheme: light; }
  html, body { margin: 0; padding: 0; background: #fff !important; color: #111 !important; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 9pt; }
  #__frag, #__frag * { font-family: ${isRtl ? SLIM_PRINT_RTL_FONT : SLIM_PRINT_FONT} !important; }
  /* Force a light document regardless of the app's active (often dark) theme */
  #__frag, #__frag * {
    background-image: none !important;
    box-shadow: none !important;
    color: #111 !important;
    border-color: #d1d5db !important;
  }
  #__frag [class*="bg-"], #__frag [style*="background"] { background-color: #fff !important; }
  #__frag [class*="bg-slate-9"], #__frag [class*="bg-gray-9"], #__frag [class*="bg-neutral-9"],
  #__frag [class*="bg-zinc-9"], #__frag [class*="bg-black"], #__frag [class*="from-slate"],
  #__frag [class*="to-indigo"], #__frag [class*="via-slate"] { background: #f8fafc !important; }
  #__frag table { width: 100%; border-collapse: collapse; table-layout: auto; }
  #__frag th, #__frag td { border: 0.5pt solid #7c8a9c !important; padding: 1.5pt 3pt !important; line-height: 1.2; text-align: ${isRtl ? "right" : "left"}; font-size: ${cellPt}pt !important; }
  /* headers keep whole words — never fragment "COUNTRY" into "COU / NTR / Y" */
  #__frag th { white-space: ${widestTableCols >= 12 ? "normal" : "nowrap"}; overflow-wrap: normal; word-break: keep-all; }
  /* (12+ columns cannot fit A4 landscape on one heading line each: they wrap BETWEEN words, never inside one) */
  /* cells wrap only at natural break points, and only break long unbroken tokens */
  #__frag td { overflow-wrap: break-word; word-break: normal; }
  #__frag thead th { background: #f1f5f9 !important; font-weight: 700; }
  #__frag thead { display: table-header-group; }
  #__frag tr { page-break-inside: avoid; break-inside: avoid; }
  #__frag .overflow-x-auto, #__frag [class*="overflow-x"],
  #__frag [class*="overflow-y"], #__frag [class*="overflow-auto"], #__frag [class*="overflow-scroll"] {
    overflow: visible !important; max-height: none !important; height: auto !important;
  }
  /* Spreadsheet-style print: screen-only minimum widths (min-w-[1700px] scroll tables) must not
     force the table wider than the paper — the preview fits whatever remains to the page width. */
  #__frag table, #__frag th, #__frag td { min-width: 0 !important; max-width: none !important; }
  #__frag thead, #__frag thead th, #__frag [class*="sticky"] { position: static !important; }
  #__frag tbody tr:nth-child(even) > td { background-color: #f8fafc !important; }
  #__frag thead tr:not(:last-child) th { background: #e2e8f0 !important; text-align: center; }
  #__frag td [class*="rounded"], #__frag td [class*="border"] { border: 0 !important; padding: 0 !important; background: transparent !important; }
  #__frag details > :not(summary) { display: none !important; }
  #__frag summary { list-style: none !important; }
  #__frag summary::-webkit-details-marker, #__frag summary::marker { display: none !important; content: "" !important; }
  #__frag img, #__frag svg { max-width: 100%; }
  /* Headings: scale to the print column and wrap at a balanced point rather than
     leaving a single orphan word ("… Communication / Centre") on its own line */
  #__frag h1 { font-size: 19px !important; line-height: 1.25 !important; }
  #__frag h2 { font-size: 15px !important; line-height: 1.3 !important; }
  #__frag h1, #__frag h2, #__frag h3 { text-wrap: balance; overflow-wrap: break-word; }
  #__frag button, #__frag input, #__frag select, #__frag textarea { display: none !important; }
  /* a printed document shows whole values: no on-screen ellipsis ("United Arab Emira…") */
  #__frag .truncate, #__frag [class*="line-clamp"], #__frag [class*="text-ellipsis"] { -webkit-line-clamp: unset !important; overflow: visible !important; white-space: normal !important; text-overflow: clip !important; max-width: none !important; }
  /* Multi-page document pagination: allow voucher root and large document containers to paginate cleanly */
  #__frag, #__frag > div, #sales-booking-voucher-root, [data-printable-document] {
    page-break-inside: auto !important;
    break-inside: auto !important;
    height: auto !important;
    max-height: none !important;
  }
  /* Keep whole sub-cards / widgets together across page breaks */
  #__frag [class*="rounded-xl"]:not(#sales-booking-voucher-root),
  #__frag [class*="rounded-2xl"]:not(#sales-booking-voucher-root),
  #__frag [class*="rounded-lg"][class*="border"]:not(#sales-booking-voucher-root),
  #__frag [data-card] {
    page-break-inside: avoid; break-inside: avoid;
  }
  /* KPI / stat card rows: keep a compact single band instead of a tall 3x2 grid */
  #__frag [class*="grid-cols-"] { gap: 6px !important; }
  #__frag [class*="md:grid-cols-4"], #__frag [class*="lg:grid-cols-4"],
  #__frag [class*="md:grid-cols-6"], #__frag [class*="lg:grid-cols-6"],
  #__frag [class*="sm:grid-cols-6"], #__frag [class*="xl:grid-cols-6"] {
    display: grid !important; grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
  }
  #__frag [class*="xl:grid-cols-3"] { display: grid !important; grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
  .no-print, .no-print-toolbar { display: none !important; }
  #__frag { padding: 4mm; }
  @media print {
    #__frag { padding: 0; }
    .page-break-before { page-break-before: always; break-before: page; }
    .page-break-after { page-break-after: always; break-after: page; }
  }
</style>
</head>
<body><div id="__frag">${inner}</div></body>
</html>`;

  printStore.openPrint(html, title);
  return true;
}

/**
 * Opens a finished sheet that is already drawn on the screen (a slip, a receipt, a viewer's pages) in the shared window, with its own look.
 * There it is printed or downloaded as PDF, Excel or Word like every other document. `css` holds rules that only the paper needs.
 */
export function printElement(target: string | HTMLElement | null, title: string, opts: { lang?: string; dir?: "ltr" | "rtl"; landscape?: boolean; css?: string } = {}): boolean {
  if (typeof document === "undefined") return false;
  const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
  if (!el) return false;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("button, input, select, textarea, script, .no-print, [data-print-exclude], [class~='print:hidden']").forEach((n) => {
    if (n.tagName === "BUTTON" && (n.textContent || "").trim() && n.closest("td, .wr-receipt")) { const text = document.createElement("span"); text.textContent = n.textContent; n.replaceWith(text); } else n.remove();
  });
  copy.removeAttribute("aria-hidden"); copy.removeAttribute("hidden");
  const lang = opts.lang || document.documentElement.lang || "en", dir = opts.dir || (["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr");
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).filter((n) => !el.contains(n)).map((n) => n.outerHTML).join("\n");
  const rules = `@page{size:A4 ${opts.landscape ? "landscape" : "portrait"};margin:8mm}html,body{margin:0!important;padding:0!important;background:#fff!important;color:#111;color-scheme:light;height:auto!important;overflow:visible!important}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}#__sheet,#__sheet *{visibility:visible!important}#__sheet>*{position:static!important;margin:0 auto!important;box-shadow:none!important;transform:none!important;max-width:100%!important}table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}${opts.css ?? ""}`;
  printStore.openPrint(`<!doctype html><html lang="${lang}" dir="${dir}" data-erp-paginate="true"><head><meta charset="utf-8"><title>${title.replace(/[<>&"]/g, "")}</title>${styles}<style>${rules}</style></head><body><div id="__sheet">${copy.outerHTML}</div></body></html>`, title, { lang });
  return true;
}

/** Replaces the fields of an entry form in the copy by the text in them. Search boxes and filters outside a form stay out. */
function writeFormValues(source: HTMLElement, copy: HTMLElement) {
  const selector = "input, select, textarea";
  const copies = copy.querySelectorAll<HTMLElement>(selector);
  source.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector).forEach((field, i) => {
    const skipped = ["password", "file", "hidden", "search", "button", "submit", "reset", "checkbox", "radio", "range", "color"];
    if (!field.closest("form, [data-erp-dialog]") || skipped.includes(field.type)) return;
    const text = field instanceof HTMLSelectElement ? Array.from(field.selectedOptions, (o) => (o.value ? o.text : "")).join(", ") : field.value;
    const span = document.createElement("span");
    span.textContent = text.trim() || "—";
    span.style.cssText = "display:block;font-weight:700;white-space:pre-wrap";
    copies[i]?.replaceWith(span);
  });
}

/**
 * Print what is on the screen through the shared preview, so it gets the form's own design. An open window (dialog) is printed
 * instead of the page behind it. The browser's own print is only the last resort.
 */
export function printScreen(title?: string): void {
  if (typeof document === "undefined") return;
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[data-erp-dialog], [role='dialog']")).filter((d) => d.getClientRects().length > 0);
  const target = dialogs[dialogs.length - 1] ?? document.querySelector<HTMLElement>("main[data-erp-content], main");
  const isDialog = !!target && dialogs.includes(target);
  // The page's translated heading (the ERP bar's title slot, then the content's own h1/h2) — the English <title> metadata is the last resort.
  const slotTitle = isDialog ? "" : document.getElementById("erp-page-title-slot")?.textContent?.trim();
  const heading = slotTitle || target?.querySelector("h1, h2")?.textContent?.trim();
  if (target && printDomFragmentViaModal(target, title || heading || document.title || "Document", { lang: document.documentElement.lang, keepValues: true, ensureHeading: !isDialog })) return;
  window.print();
}

/** Number of logical columns of a table (the widest header/body row, colSpan aware). */
export function logicalColumnCount(table: HTMLTableElement): number {
  let max = 0;
  Array.from(table.rows).forEach((row) => {
    const n = Array.from(row.cells).reduce((sum, c) => sum + Math.max(1, c.colSpan || 1), 0);
    if (n > max) max = n;
  });
  return max;
}

export function cellAtLogicalColumn(row: HTMLTableRowElement, col: number): HTMLTableCellElement | null {
  let pos = 0;
  for (const cell of Array.from(row.cells)) {
    const span = Math.max(1, cell.colSpan || 1);
    if (col >= pos && col < pos + span) return cell;
    pos += span;
  }
  return null;
}

/** Marks a page can put on a row-action column (header or cells) so it never prints, in any language. */
export const PRINT_HIDE_COLUMN_SELECTOR = "[data-print-hide], [data-print-exclude], [data-row-actions], [data-table-actions], [data-col='actions'], .no-print, .erp-no-print";

const normLabel = (text: string) => (text || "").replace(/[\s\u200c\u200f\u200e]+/g, " ").replace(/^[\s:：•·\-–—()[\]]+|[\s:：•·\-–—()[\]]+$/g, "").trim().toLocaleLowerCase();

let actionLabels: Set<string> | null = null;
/**
 * Every translation of the "Action" / "Actions" column heading in the central dictionary (EN / UR / AR / FA / PS),
 * normalised. Built once from lib/i18n/ui.ts, so a new translated key is picked up without touching this file.
 */
export function actionHeaderLabels(): ReadonlySet<string> {
  if (actionLabels) return actionLabels;
  const set = new Set<string>(["action", "actions", "action(s)", "row actions"]);
  try {
    const dicts = getUiDictionaries() as unknown as Record<string, Record<string, string>>;
    const en = dicts.en || {};
    for (const key of Object.keys(en)) {
      if (!set.has(normLabel(en[key]))) continue;
      for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
        const v = dicts[lang]?.[key];
        if (v) set.add(normLabel(v));
      }
    }
  } catch {
    /* dictionary unavailable — the English labels and the column marks still work */
  }
  set.delete("");
  actionLabels = set;
  return set;
}

/** Is this column heading an "Action(s)" heading in any of the five ERP languages? */
export function isActionHeaderLabel(text: string | null | undefined): boolean {
  const n = normLabel(String(text ?? ""));
  return !!n && actionHeaderLabels().has(n);
}

const CONTROL_SELECTOR = "button:not([data-print-text]), a, input, select, textarea, svg, [role='menu'], [role='menuitem'], [role='button']:not([data-print-text])";

/** Business text in a cell once its controls (buttons, links, icons, menus) are left out. */
function cellDataText(cell: Element): string {
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll(CONTROL_SELECTOR).forEach((n) => n.remove());
  return (copy.textContent || "").trim();
}

/** A cell that holds only icon buttons (no words on them, no business text beside them). */
function isIconControlCell(cell: Element): boolean {
  const buttons = Array.from(cell.querySelectorAll("button:not([data-print-text]), [role='button']:not([data-print-text])"));
  if (!buttons.length || cellDataText(cell)) return false;
  return buttons.every((b) => !(b.textContent || "").trim());
}

/**
 * Remove row-action columns from a table — language-independent (owner rule: prints are the same in EN / UR / PS / FA / AR):
 *  1. a leaf header cell marked {@link PRINT_HIDE_COLUMN_SELECTOR} (`data-print-hide` is the canonical mark), or a column whose
 *     body cells carry that mark;
 *  2. a header reading "Action(s)" in any of the five languages (from the dictionary) whose cells hold no business text
 *     (an audit-trail "Action" column with "Created / Updated" stays);
 *  3. an empty header over buttons / links, or any column whose every filled cell is icon-only buttons.
 * Works on the leaf header row by logical column index; spanning group cells are narrowed (colSpan − 1) instead of deleted.
 */
export function removeActionColumns(table: HTMLTableElement): void {
  const headRows = table.tHead ? Array.from(table.tHead.rows) : table.rows[0] ? [table.rows[0]] : [];
  const leaf = headRows[headRows.length - 1];
  if (!leaf) return;
  const bodyRows = Array.from(table.rows).filter((r) => !headRows.includes(r) && !(r.parentElement && r.parentElement.tagName === "TFOOT"));
  const bodyCells = (col: number) =>
    bodyRows.map((r) => cellAtLogicalColumn(r, col)).filter((c): c is HTMLTableCellElement => !!c && Math.max(1, c.colSpan || 1) === 1);
  const actionCols: number[] = [];
  let pos = 0;
  for (const c of Array.from(leaf.cells)) {
    const span = Math.max(1, c.colSpan || 1);
    if (span === 1) {
      const txt = (c.textContent || "").trim();
      const cells = bodyCells(pos);
      const marked = c.matches(PRINT_HIDE_COLUMN_SELECTOR) || (cells.length > 0 && cells.every((b) => b.matches(PRINT_HIDE_COLUMN_SELECTOR) || !b.textContent?.trim()) && cells.some((b) => b.matches(PRINT_HIDE_COLUMN_SELECTOR)));
      // a translated "Action(s)" heading over buttons / links, or over empty cells; plain text under it is data (audit "Action")
      const labelled = isActionHeaderLabel(txt) && (cells.some((b) => b.querySelector(CONTROL_SELECTOR)) || cells.every((b) => !cellDataText(b)));
      const emptyOverControls = txt === "" && (c.querySelectorAll("button,a").length > 0 || (cells.some((b) => b.querySelector(CONTROL_SELECTOR)) && cells.every((b) => !cellDataText(b))));
      const filled = cells.filter((b) => (b.textContent || "").trim() || b.querySelector("button,[role='button']"));
      const iconOnly = filled.length > 0 && filled.every(isIconControlCell) && cells.every((b) => !cellDataText(b));
      if (marked || labelled || emptyOverControls || iconOnly) actionCols.push(pos);
    }
    pos += span;
  }
  // remove right-to-left so earlier logical indexes stay valid
  actionCols.sort((a, b) => b - a).forEach((col) => {
    Array.from(table.rows).forEach((row) => {
      const cell = cellAtLogicalColumn(row, col);
      if (!cell) return;
      if (cell.colSpan > 1) cell.colSpan -= 1;
      else cell.remove();
    });
  });
}
