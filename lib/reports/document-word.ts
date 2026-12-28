import type { Align, Block, Cell, Picture, Run } from "@/lib/reports/document-blocks";
import type { OfficeOptions } from "@/lib/reports/document-excel";

export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** A zip without compression: all a Word file needs. */
export function zip(files: Array<[string, Uint8Array]>): Uint8Array {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < d.length; i += 1) c = table[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts: Uint8Array[] = [], central: Uint8Array[] = []; let at = 0;
  const pack = (sizes: Array<[2 | 4, number]>, tail: Uint8Array) => { const n = sizes.reduce((a, [s]) => a + s, 0), out = new Uint8Array(n + tail.length), v = new DataView(out.buffer); let p = 0; for (const [s, x] of sizes) { if (s === 2) v.setUint16(p, x, true); else v.setUint32(p, x, true); p += s; } out.set(tail, n); return out; };
  for (const [name, data] of files) {
    const id = new TextEncoder().encode(name), sum = crc(data), common: Array<[2 | 4, number]> = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, sum], [4, data.length], [4, data.length], [2, id.length], [2, 0]];
    const head = pack([[4, 0x04034b50], ...common], id);
    central.push(pack([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]], id));
    parts.push(head, data); at += head.length + data.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0), all = [...parts, ...central, pack([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]], new Uint8Array())];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

export function wordOf(blocks: Block[], { title, rtl, landscape }: OfficeOptions): Uint8Array {
  let small = 1; // letters of a crowded table
  const MM = 56.7, page = landscape ? [16838, 11906] : [11906, 16838], margin = Math.round(10 * MM), room = page[0] - margin * 2, pictures: Picture[] = [];
  const jc = (a: Align) => (a === "center" ? "center" : a === "end" ? "right" : "left"); // in a right-to-left paragraph Word reads "left" as its beginning
  const para = (inner: string, a: Align, more = "") => `<w:p><w:pPr>${more}${rtl ? "<w:bidi/>" : ""}<w:spacing w:before="0" w:after="20"/><w:jc w:val="${jc(a)}"/></w:pPr>${inner}</w:p>`;
  const words = (r: Run, light: boolean, bold: boolean, latin = false) => {
    const size = Math.round(Math.max(5, Math.min(26, Math.max(7, r.size)) * small) * 2), color = r.color && !(light && /^[D-F].[D-F].[D-F]./.test(r.color)) ? `<w:color w:val="${r.color}"/>` : "";
    const look = `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${r.bold || bold ? "<w:b/><w:bCs/>" : ""}${color}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${RTL.test(r.text) ? "<w:rtl/>" : ""}</w:rPr>`;
    return `<w:r>${look}${r.text.split("\n").map((x) => (x ? `<w:t xml:space="preserve">${esc(latin ? `\u200e${x}\u200e` : x)}</w:t>` : "")).join("<w:br/>")}</w:r>`;
  };
  const drawing = (p: Picture, max: number) => {
    const k = Math.min(1, max / (p.w * 15)), cx = Math.round(p.w * k * 9525), cy = Math.round(p.h * k * 9525), id = pictures.push(p);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdP${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const LINE = 'w:val="single" w:sz="4" w:space="0" w:color="9AA8BA"', box = (on: boolean) => ["top", "left", "bottom", "right"].map((s) => `<w:${s} ${on ? LINE : 'w:val="nil"'}/>`).join("");
  const grid = (widths: number[], total: number) => { const sum = widths.reduce((a, b) => a + b, 0) || 1; return widths.map((w) => Math.max(120, Math.floor((w / sum) * total))); };
  /** The columns of a table: as wide as on the paper, but no number or word is broken; when even that does not fit, the letters get smaller. */
  const fit = (b: Extract<Block, { kind: "table" }>, total: number) => {
    const least = b.widths.map(() => 260);
    const longest = (list: Block[]): number => Math.max(0, ...list.map((x) => (x.kind === "text" ? Math.max(0, ...x.runs.map((r) => r.text).join("").split(/\s+/).map((w) => Math.min(w.length, 22) * Math.min(26, Math.max(7, Math.max(...x.runs.map((r) => r.size)))) * (x.runs.some((r) => r.bold) ? 12.4 : 11.4))) : x.kind === "picture" ? Math.min(x.picture.w * 15, 1800) : 0)));
    b.rows.forEach((cells, r) => { if (b.rows.slice(0, r).some((l) => l.some((c) => c.rows > 1))) return; let k = 0; cells.forEach((c) => { if (c.span === 1 && k < least.length) least[k] = Math.max(least[k], longest(c.blocks) * (c.head ? 1.08 : 1) + 190); k += c.span; }); });
    const sum = least.reduce((x, y) => x + y, 0), scale = Math.max(0.6, Math.min(1, (0.84 * total) / sum)), min = least.map((x) => x * Math.min(1, (0.84 * total) / sum)), want = grid(b.widths, total);
    const over = want.map((w, i) => Math.max(0, w - min[i])), lack = want.reduce((n, w, i) => n + Math.max(0, min[i] - w), 0), slack = over.reduce((x, y) => x + y, 0) || 1;
    return { cols: want.map((w, i) => Math.floor(w < min[i] ? min[i] : w - (over[i] / slack) * lack)), scale };
  };
  const cell = (c: Cell, wide: number, span: number, on: boolean, merge = ""): string => {
    const fill = c.fill && c.fill !== "FFFFFF" ? c.fill : undefined, inner = merge === "more" ? para("", "start") : body(c.blocks, wide - 160, !fill, Boolean(c.head));
    return `<w:tc><w:tcPr><w:tcW w:w="${wide}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${merge ? `<w:vMerge${merge === "first" ? ' w:val="restart"' : ""}/>` : ""}<w:tcBorders>${box(on)}</w:tcBorders>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ""}<w:vAlign w:val="center"/></w:tcPr>${/<\/w:p>$/.test(inner) ? inner : inner + para("", "start")}</w:tc>`;
  };
  const open = (cols: number[]) => `<w:tbl><w:tblPr>${rtl ? "<w:bidiVisual/>" : ""}<w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
  const gap = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="100" w:lineRule="exact"/></w:pPr></w:p>`;
  function body(list: Block[], wide: number, light = true, bold = false): string {
    return list.map((b) => {
      if (b.kind === "break") return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (b.kind === "text") { const latin = rtl && !b.runs.some((r) => RTL.test(r.text)); return para(b.runs.map((r) => words(r, light, bold, latin)).join(""), b.align, b.line ? `<w:pBdr><w:top ${LINE}/></w:pBdr>` : ""); }
      if (b.kind === "picture") return para(drawing(b.picture, wide), b.align);
      if (b.kind === "row") { const cols = grid(b.cells.map((c) => c.width), wide); return `${open(cols)}<w:tr>${b.cells.map((c, i) => cell(c, cols[i], 1, Boolean(c.border))).join("")}</w:tr></w:tbl>${gap}`; }
      const { cols, scale } = fit(b, wide), held: Array<{ until: number; span: number; cell: Cell } | undefined> = [];
      const before = small; small *= scale;
      const rows = b.rows.map((cells, r) => {
        let k = 0, out = ""; const still = () => { while (held[k] && held[k]!.until > r) { const h = held[k]!; out += cell(h.cell, cols.slice(k, k + h.span).reduce((x, y) => x + y, 0), h.span, b.border, "more"); k += h.span; } };
        for (const c of cells) { still(); if (k >= cols.length) break; const span = Math.min(c.span, cols.length - k), w = cols.slice(k, k + span).reduce((x, y) => x + y, 0); if (c.rows > 1) held[k] = { until: r + c.rows, span, cell: c }; out += cell(c, w, span, b.border || Boolean(c.border), c.rows > 1 ? "first" : ""); k += span; }
        still();
        if (k < cols.length) out += cell({ blocks: [], span: 1, rows: 1, width: 1, ...(r < b.headRows ? { fill: cells.at(-1)?.fill } : {}) }, cols.slice(k).reduce((x, y) => x + y, 0), cols.length - k, b.border);
        return `<w:tr><w:trPr><w:cantSplit/>${r < b.headRows ? "<w:tblHeader/>" : ""}</w:trPr>${out}</w:tr>`;
      });
      small = before;
      return `${open(cols)}${rows.join("")}</w:tbl>${gap}`;
    }).join("");
  }
  const inner = body(blocks, room), NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PKG = "http://schemas.openxmlformats.org/package/2006";
  const text = (s: string) => new TextEncoder().encode(XML + s);
  return zip([
    ["[Content_Types].xml", text(`<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${WORD_TYPE}.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`)],
    ["_rels/.rels", text(`<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`)],
    ["docProps/core.xml", text(`<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`)],
    ["word/document.xml", text(`<w:document ${NS}><w:body>${inner}<w:sectPr><w:pgSz w:w="${page[0]}" w:h="${page[1]}"${landscape ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="300" w:footer="300" w:gutter="0"/></w:sectPr></w:body></w:document>`)],
    ["word/_rels/document.xml.rels", text(`<Relationships xmlns="${PKG}/relationships">${pictures.map((_, i) => `<Relationship Id="rIdP${i + 1}" Type="${REL}/image" Target="media/p${i + 1}.png"/>`).join("")}</Relationships>`)],
    ...pictures.map((p, i): [string, Uint8Array] => [`word/media/p${i + 1}.png`, p.data])
  ]);
}
