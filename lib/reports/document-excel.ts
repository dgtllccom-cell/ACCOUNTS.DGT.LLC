import { numberOf, plain, type Align, type Block, type Cell, type Picture } from "@/lib/reports/document-blocks";

export type OfficeOptions = { title: string; rtl: boolean; landscape: boolean };
export const EXCEL_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const firstText = (blocks: readonly Block[]): Extract<Block, { kind: "text" }> | undefined => { for (const b of blocks) { if (b.kind === "text") return b; if (b.kind === "row") { const x = firstText(b.cells.flatMap((c) => c.blocks)); if (x) return x; } } return undefined; };
const picturesOf = (blocks: readonly Block[]): Picture[] => blocks.flatMap((b) => (b.kind === "picture" ? [b.picture] : b.kind === "row" ? b.cells.flatMap((c) => picturesOf(c.blocks)) : []));
const columns = (b: Extract<Block, { kind: "table" }>) => b.widths.length;
/** Shares `n` columns among cells by their width on the paper; every cell gets at least one. */
export function shares(widths: number[], n: number): number[] {
  const k = widths.length, sum = widths.reduce((a, b) => a + b, 0) || 1, out: number[] = [];
  let used = 0, seen = 0;
  widths.forEach((w, i) => { seen += w; const end = i === k - 1 ? n : Math.min(n - (k - 1 - i), Math.max(used + 1, Math.round((seen / sum) * n))); out.push(end - used); used = end; });
  return out;
}

const pale = (color?: string) => Boolean(color && /^[D-F].[D-F].[D-F]./.test(color));
/** Lines of different size, weight or colour stay so inside one cell. */
function mixed(blocks: readonly Block[], head: boolean, ground: boolean) {
  if (blocks.some((b) => b.kind !== "text")) return null;
  const runs = blocks.flatMap((b, i) => (b.kind === "text" ? b.runs.map((r, k) => ({ ...r, text: (i && !k ? "\n" : "") + r.text.replace(/\u00a0/g, " ") })) : [])), look = (r: (typeof runs)[number]) => `${Math.round(r.size)}|${Boolean(r.bold)}|${r.color}`;
  if (new Set(runs.map(look)).size < 2) return null;
  return { richText: runs.map((r) => ({ text: r.text, font: { name: "Arial", size: Math.min(18, Math.max(8, Math.round(r.size))), bold: Boolean(r.bold || head), ...(r.color && (ground || !pale(r.color)) ? { color: { argb: `FF${r.color}` } } : {}) } })) };
}

export async function excelOf(blocks: Block[], { title, rtl, landscape }: OfficeOptions): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default, book = new ExcelJS.Workbook();
  const name = title.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).replace(/^'|'$/g, "") || "Report";
  const sheet = book.addWorksheet(name, { views: [{ rightToLeft: rtl, showGridLines: false }], pageSetup: { paperSize: 9, orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } } });
  const every = (list: Block[]): Block[] => list.flatMap((b) => [b, ...(b.kind === "row" ? every(b.cells.flatMap((c) => c.blocks)) : [])]);
  const most = every(blocks).reduce((m, b) => Math.max(m, b.kind === "table" ? columns(b) : b.kind === "row" ? b.cells.length : 1), 4), width = Array.from({ length: most }, () => 9);
  const line = { style: "thin" as const, color: { argb: "FFB6C2D1" } }, frame = { top: line, left: line, bottom: line, right: line };
  let at = 1;
  const put = (row: number, col: number, span: number, rows: number, c: { blocks: Block[]; head?: boolean; fill?: string }, border: boolean, own?: Align) => {
    const cell = sheet.getCell(row, col), text = plain(c.blocks), n = c.head ? null : numberOf(text), t = firstText(c.blocks), run = t?.runs[0];
    if (span > 1 || rows > 1) sheet.mergeCells(row, col, row + rows - 1, col + span - 1);
    if (n) { cell.value = n.value; cell.numFmt = n.format; } else if (text) cell.value = mixed(c.blocks, Boolean(c.head), Boolean(c.fill)) ?? text;
    const place = own ?? t?.align ?? "start";
    cell.alignment = { vertical: "middle", wrapText: true, horizontal: place === "center" ? "center" : (place === "end") !== rtl ? "right" : "left", readingOrder: rtl && /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(text) ? "rtl" : "ltr" };
    // white letters need their dark ground; without one they would be lost
    const light = pale(run?.color) && !c.fill;
    cell.font = { name: "Arial", size: Math.min(18, Math.max(9, Math.round(run?.size ?? 9))), bold: Boolean(c.head || (t && t.runs.every((r) => r.bold || !r.text.trim()))), ...(run?.color && !light ? { color: { argb: `FF${run.color}` } } : {}) };
    if (c.fill && c.fill !== "FFFFFF") cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${c.fill}` } };
    if (border) for (let r = row; r < row + rows; r += 1) for (let k = col; k < col + span; k += 1) sheet.getCell(r, k).border = frame;
    if (!border && t?.line) for (let k = col; k < col + span; k += 1) sheet.getCell(row, k).border = { top: line };
    return { text, span, size: cell.font.size ?? 9 };
  };
  const tall = (row: number, cells: { text: string; span: number; size: number }[], from: number[]) => {
    const lines = Math.max(1, ...cells.map((c, i) => { const room = width.slice(from[i] - 1, from[i] - 1 + c.span).reduce((a, b) => a + b, 0) * 1.05; return c.text.split("\n").reduce((n, x) => n + Math.max(1, Math.ceil(x.length / Math.max(4, room))), 0); }));
    sheet.getRow(row).height = Math.min(400, Math.max(15, lines * Math.max(12.5, Math.max(...cells.map((c) => c.size), 9) * 1.35)));
  };
  const heights: Array<() => void> = [];
  const pictures = (blocksOf: Block[], col: number) => { let left = 0; for (const p of picturesOf(blocksOf).slice(0, 3)) { const k = Math.min(1, 64 / p.h, 220 / p.w); const id = book.addImage({ buffer: p.data as never, extension: "png" }); sheet.addImage(id, { tl: { col: col - 1 + left, row: at - 1 + 0.1 } as never, ext: { width: p.w * k, height: p.h * k } }); left += 1; const row = at; heights.push(() => { sheet.getRow(row).height = Math.max(sheet.getRow(row).height ?? 15, p.h * k * 0.75 + 6); }); } };
  const table = (b: Extract<Block, { kind: "table" }>) => {
    const own = columns(b), spread = own === most ? Array.from({ length: own }, () => 1) : shares(b.widths, most), start = spread.map((_, i) => 1 + spread.slice(0, i).reduce((x, y) => x + y, 0)), busy: number[] = [], long: number[][] = [];
    b.rows.forEach((cells: Cell[], r) => {
      const row = at, said: { text: string; span: number; size: number }[] = [], from: number[] = []; let k = 0;
      cells.forEach((c) => {
        while ((busy[k] ?? 0) > r) k += 1;
        if (k >= own) return;
        const span = Math.min(c.span, own - k), wide = spread.slice(k, k + span).reduce((x, y) => x + y, 0), rows = Math.min(c.rows, b.rows.length - r);
        for (let i = 0; i < span; i += 1) if (rows > 1) busy[k + i] = r + rows;
        pictures(c.blocks, start[k]);
        const x = put(row, start[k], wide, rows, c, b.border || Boolean(c.border));
        if (wide === 1) (long[start[k] - 1] ??= []).push(...x.text.split("\n").map((y) => (c.head ? Math.max(...y.split(" ").map((z) => z.length)) : Math.min(y.length, 42)) + 2.5));
        if (rows === 1) { said.push(x); from.push(start[k]); }
        k += span;
      });
      if (r < b.headRows && k > 0) for (; k < own; k += 1) if ((busy[k] ?? 0) <= r) put(row, start[k], spread[k], 1, { blocks: [], head: true, fill: cells.at(-1)?.fill }, b.border);
      if (said.length) heights.push(() => tall(row, said, from));
      at += 1;
    });
    // as wide as nearly all of its lines; one long remark does not widen a whole column
    long.forEach((l, i) => { const by = [...l].sort((x, y) => x - y); width[i] = Math.max(width[i], Math.min(42, by[Math.min(by.length - 1, Math.floor(by.length * 0.92))])); });
    at += 1;
  };
  const add = (b: Block) => {
    if (b.kind === "break") return;
    if (b.kind === "picture") { pictures([b], 1); at += 1; return; }
    if (b.kind === "text") { const row = at, x = put(row, 1, most, 1, { blocks: [b] }, false); if (x.text) { heights.push(() => tall(row, [x], [1])); at += 1; } return; }
    if (b.kind === "table") { table(b); return; }
    // a list or table that stands beside something keeps its own lines
    if (b.cells.some((c) => every(c.blocks).some((x) => x.kind === "table"))) { b.cells.forEach((c) => c.blocks.forEach(add)); return; }
    const spread = shares(b.cells.map((c) => c.width), most), row = at, said: { text: string; span: number; size: number }[] = [], from: number[] = []; let col = 1;
    b.cells.forEach((c, i) => { pictures(c.blocks, col); const x = put(row, col, spread[i], 1, c, Boolean(c.border)); said.push(x); from.push(col); col += spread[i]; });
    heights.push(() => tall(row, said, from)); at += 1;
  };
  blocks.forEach(add);
  // a short document still fills its page
  const total = width.reduce((a, b) => a + b, 0), page = landscape ? 135 : 92;
  if (total < page) width.forEach((w, i) => { width[i] = w * (page / total); });
  width.forEach((w, i) => { sheet.getColumn(i + 1).width = w; });
  heights.forEach((x) => x());
  return new Uint8Array(await book.xlsx.writeBuffer() as ArrayBuffer);
}
