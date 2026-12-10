/**
 * Loading Record Details — A4 print (owner design 08-Dec-2026, "Loading Record Details — Print (A4)").
 *
 * Prints exactly what the Loading Record Details screen shows (same labels, same values, every language) on one A4
 * sheet: a title bar, the five detail cards as 3 + 2, the goods & container statement, the summary and three
 * signature lines. It copies the on-screen node into a print window with the app's own stylesheets, then adds an
 * A4 layer on top, so nothing is re-typed and no value can differ from the screen.
 */

export type LoadingRecordPrintLabels = {
  preparedBy: string;
  checkedBy: string;
  approvedBy: string;
  printedOn: string;
  page: string;
};

const A4_CSS = `
  @page { size: A4 portrait; margin: 9mm; }
  html, body { background: #fff !important; margin: 0; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 10.5px; }
  .lr-sheet { width: 192mm; margin: 0 auto; padding: 4mm 0; color: #111827; }
  .lr-sheet [data-print-hide] { display: none !important; }
  .lr-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 3px solid #0f3d5e; padding-bottom: 8px; margin-bottom: 10px; }
  .lr-head h1 { font-size: 17px; font-weight: 800; margin: 0; }
  .lr-head .sub { font-size: 10px; color: #4b5563; margin-top: 3px; }
  .lr-head .badge { font-size: 9px; font-weight: 800; letter-spacing: .6px; padding: 4px 10px; border-radius: 999px; background: #e8f5ee; color: #146c43; white-space: nowrap; }
  /* the five cards: 3 on the first row, 2 on the second */
  .lr-sheet .lr-cards { display: grid !important; grid-template-columns: repeat(6, minmax(0, 1fr)) !important; gap: 8px !important; }
  .lr-sheet .lr-cards > * { grid-column: span 2; box-shadow: none !important; padding: 8px 10px !important; break-inside: avoid; }
  .lr-sheet .lr-cards > *:nth-child(4), .lr-sheet .lr-cards > *:nth-child(5) { grid-column: span 3; }
  .lr-sheet .lr-body { padding: 0 !important; overflow: visible !important; max-height: none !important; }
  .lr-sheet .lr-body > * + * { margin-top: 10px !important; }
  .lr-sheet .overflow-x-auto, .lr-sheet .overflow-auto { overflow: visible !important; }
  .lr-sheet table { width: 100% !important; min-width: 0 !important; font-size: 9px !important; }
  .lr-sheet th, .lr-sheet td { padding: 4px 5px !important; white-space: normal !important; }
  .lr-sheet .truncate { overflow: visible !important; white-space: normal !important; text-overflow: clip !important; max-width: none !important; }
  .lr-signs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; margin-top: 34px; text-align: center; font-size: 10px; color: #4b5563; }
  .lr-signs div { border-top: 1px solid #6b7280; padding-top: 4px; }
  .lr-foot { display: flex; justify-content: space-between; margin-top: 10px; padding-top: 5px; border-top: 1px solid #e5e7eb; font-size: 8.5px; color: #6b7280; }
  @media screen { body { background: #e5e7eb !important; } .lr-sheet { background: #fff; padding: 9mm; margin: 16px auto; box-shadow: 0 8px 24px rgba(0,0,0,.12); } }
`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

/**
 * Opens the print window for one loading record.
 * `body` is the screen's body node (the five cards, statement and summary); `title`, `subtitle` and `status` are the
 * texts of its header, already in the user's language.
 */
export function printLoadingRecord(opts: {
  body: HTMLElement;
  title: string;
  subtitle: string;
  status: string;
  brand: string;
  labels: LoadingRecordPrintLabels;
  lang?: string;
  dir?: "ltr" | "rtl";
}): boolean {
  if (typeof window === "undefined") return false;
  const w = window.open("", "_blank");
  if (!w) return false;
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((n) => n.outerHTML)
    .join("\n");
  const clone = opts.body.cloneNode(true) as HTMLElement;
  clone.classList.add("lr-body");
  const cards = clone.querySelector("[data-loading-record-cards]");
  if (cards) cards.classList.add("lr-cards");
  const stamp = new Date().toLocaleString(opts.lang || undefined);
  const { labels } = opts;
  w.document.open();
  w.document.write(`<!doctype html><html lang="${esc(opts.lang || "en")}" dir="${opts.dir || "ltr"}"><head><meta charset="utf-8" />
    <title>${esc(opts.title)}</title><base href="${esc(window.location.origin)}/" />${styles}<style>${A4_CSS}</style></head>
    <body><div class="lr-sheet">
      <div class="lr-head"><div><div class="sub" style="font-weight:700;letter-spacing:.4px;text-transform:uppercase">${esc(opts.brand)}</div><h1>${esc(opts.title)}</h1><div class="sub">${esc(opts.subtitle)}</div></div>
        ${opts.status ? `<span class="badge">${esc(opts.status)}</span>` : ""}</div>
      ${clone.outerHTML}
      <div class="lr-signs"><div>${esc(labels.preparedBy)}</div><div>${esc(labels.checkedBy)}</div><div>${esc(labels.approvedBy)}</div></div>
      <div class="lr-foot"><span>${esc(labels.printedOn)}: ${esc(stamp)} · ${esc(opts.brand)}</span><span>${esc(labels.page)} 1</span></div>
    </div>
    <script>window.addEventListener("load", function () { setTimeout(function () { window.focus(); window.print(); }, 350); });</script>
    </body></html>`);
  w.document.close();
  return true;
}
