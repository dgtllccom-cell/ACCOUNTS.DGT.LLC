/** Leaves out or adds columns in the tables of a finished document. Works on the print copy only; the ERP record is not touched. */
import { cellAtLogicalColumn, logicalColumnCount } from "@/lib/reports/print-dom-fragment";

const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);

/** The row that names each column: the last heading row. Tables with joined rows are left alone, their columns cannot be told apart. */
function headingRow(table: HTMLTableElement): HTMLTableRowElement | null {
  const rows = Array.from(table.rows);
  const first = rows[0];
  const row = table.tHead?.rows[table.tHead.rows.length - 1] ?? (first && Array.from(first.cells).every((c) => c.tagName === "TH") ? first : null);
  if (!row || row.cells.length < 2 || rows.length < 2) return null;
  if (rows.some((r) => Array.from(r.cells).some((c) => c.rowSpan > 1))) return null;
  // every column needs its own heading
  return Array.from(row.cells).every((c) => c.colSpan <= 1) && row.cells.length === logicalColumnCount(table) ? row : null;
}

const dataTables = (doc: Document) => Array.from(doc.querySelectorAll("table"))
  .filter((table) => !table.querySelector("table"))
  .flatMap((table) => { const head = headingRow(table); return head ? [{ table, head }] : []; });

/** Headings the user can leave out, in the order they are printed. */
export function columnHeadings(doc: Document): string[] {
  return [...new Set(dataTables(doc).flatMap(({ head }) => Array.from(head.cells, (c) => clean(c.textContent))))].filter(Boolean);
}

function removeColumn(table: HTMLTableElement, col: number): void {
  for (const row of Array.from(table.rows)) {
    const cell = cellAtLogicalColumn(row, col);
    if (!cell) continue;
    if (cell.colSpan > 1) cell.colSpan -= 1; else cell.remove();
  }
  const cols = table.querySelectorAll("colgroup > col");
  if (Array.from(cols).every((c) => ((c as HTMLTableColElement).span || 1) === 1)) cols[col]?.remove();
}

function addColumn(table: HTMLTableElement, head: HTMLTableRowElement, title: string): void {
  const width = logicalColumnCount(table);
  for (const row of Array.from(table.rows)) {
    const last = row.cells[row.cells.length - 1];
    if (!last) continue;
    // a line that runs over the whole table keeps running over the whole table
    if (row !== head && row.cells.length === 1 && last.colSpan >= width) { last.colSpan += 1; continue; }
    const cell = last.cloneNode(false) as HTMLTableCellElement;
    cell.removeAttribute("id"); cell.removeAttribute("colspan"); cell.style.removeProperty("width");
    if (row === head) cell.textContent = title;
    row.appendChild(cell);
  }
}

export function applyColumns(doc: Document, hide: string[] | undefined, add: string[] | undefined, same: (a: string, b: string) => boolean = (a, b) => a === b): void {
  if (!hide?.length && !add?.length) return;
  const tables = dataTables(doc);
  for (const { table, head } of tables) {
    const off = Array.from(head.cells, (c, i) => [i, clean(c.textContent)] as const).filter(([, h]) => h && hide?.some((x) => same(x, h))).map(([i]) => i);
    // a table never loses its last column
    off.slice(0, head.cells.length - 1).reverse().forEach((col) => removeColumn(table, col));
  }
  const main = tables.sort((a, b) => b.table.rows.length * b.head.cells.length - a.table.rows.length * a.head.cells.length)[0];
  if (main) add?.forEach((title) => addColumn(main.table, main.head, title));
}
