/**
 * Reads a printed document (the rendered page of the shared print window) into plain blocks: text, tables, things that stand side by side,
 * pictures. Excel and Word files are made from these blocks, so they hold exactly what the paper shows, in its language and direction.
 */
export type Run = { text: string; bold?: boolean; color?: string; size: number };
export type Align = "start" | "center" | "end";
export type Picture = { data: Uint8Array; w: number; h: number };
export type Cell = { blocks: Block[]; span: number; rows: number; head?: boolean; fill?: string; border?: boolean; width: number };
export type Block =
  | { kind: "text"; runs: Run[]; align: Align; line?: boolean }
  | { kind: "table"; rows: Cell[][]; widths: number[]; border: boolean; headRows: number }
  | { kind: "row"; cells: Cell[] }
  | { kind: "picture"; picture: Picture; align: Align }
  | { kind: "break" };

const SKIP = "script,style,link,meta,template,noscript,.no-print,.no-print-toolbar,.screen-only,[data-erp-seal],[class*='watermark' i],[aria-hidden='true']:not(img):not(svg)";
const hex = (css: string): string | undefined => {
  const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(css);
  return m && (m[4] === undefined || Number(m[4]) > 0.2) ? [m[1], m[2], m[3]].map((x) => Math.round(Number(x)).toString(16).padStart(2, "0")).join("").toUpperCase() : undefined;
};
const px = (v: string) => Number.parseFloat(v) || 0;

/** Pictures are read first: drawing them needs time, reading the page does not. */
async function pictures(root: Element): Promise<Map<Element, Picture>> {
  const out = new Map<Element, Picture>(), doc = root.ownerDocument;
  for (const el of Array.from(root.querySelectorAll("img,svg,canvas")).slice(0, 60)) {
    const box = el.getBoundingClientRect(), w = Math.round(box.width), h = Math.round(box.height);
    if (w < 12 || h < 12 || el.closest(SKIP) || el.parentElement?.closest("svg")) continue;
    try {
      let source = el as CanvasImageSource;
      if (el.tagName.toLowerCase() === "svg") {
        const copy = el.cloneNode(true) as Element; copy.setAttribute("xmlns", "http://www.w3.org/2000/svg"); copy.setAttribute("width", String(w)); copy.setAttribute("height", String(h));
        const image = doc.createElement("img"); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`; await image.decode(); source = image;
      }
      const canvas = doc.createElement("canvas"); canvas.width = w * 2; canvas.height = h * 2;
      canvas.getContext("2d")!.drawImage(source, 0, 0, w * 2, h * 2);
      const text = atob(canvas.toDataURL("image/png").split(",")[1]);
      out.set(el, { data: Uint8Array.from(text, (c) => c.charCodeAt(0)), w, h });
    } catch { /* a picture of another site cannot be read; the document goes on without it */ }
  }
  return out;
}

export async function readDocument(root: HTMLElement): Promise<Block[]> {
  const win = root.ownerDocument.defaultView!, seen = await pictures(root), css = (el: Element) => win.getComputedStyle(el);
  const rtl = (el: Element) => css(el).direction === "rtl";
  const align = (el: Element): Align => { const a = css(el).textAlign, r = rtl(el); return a.includes("center") ? "center" : a === "end" || a === (r ? "left" : "right") ? "end" : "start"; };
  const hidden = (el: Element) => {
    if (el.matches(SKIP)) return true;
    const s = css(el);
    return s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.25;
  };
  const inline = (el: Element) => /^(inline|contents|ruby)/.test(css(el).display) && !["IMG", "svg", "CANVAS", "TABLE"].includes(el.tagName);
  const cut = (el: Element, side: "breakBefore" | "breakAfter") => ["page", "always", "left", "right"].includes(css(el)[side]);
  const sides = (el: Element) => { const s = css(el); return [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map((v, i) => px(v) > 0 && [s.borderTopStyle, s.borderRightStyle, s.borderBottomStyle, s.borderLeftStyle][i] !== "none"); };
  const framed = (el: Element) => sides(el).filter(Boolean).length >= 3;

  const run = (node: Text, into: Run[]) => {
    const el = node.parentElement!, s = css(el), keep = s.whiteSpace.startsWith("pre");
    let text = keep ? node.data : node.data.replace(/\s+/g, " ");
    if (!text || (!into.length && !text.trim())) return;
    if (!keep && (!into.length || /[\s\n]$/.test(into.at(-1)!.text))) text = text.replace(/^ /, "");
    if (!text) return;
    if (s.textTransform === "uppercase") text = text.toUpperCase();
    // two names that a margin holds apart on the paper keep a space between them
    const last = into.at(-1);
    if (last && !/\s$/.test(last.text) && !/^\s/.test(text) && node === el.firstChild && el.previousSibling && px(s.marginInlineStart) + px(s.paddingInlineStart) + px(el.previousElementSibling ? css(el.previousElementSibling).marginInlineEnd : "") > 2) last.text += " ";
    into.push({ text, bold: Number(s.fontWeight) >= 600 || undefined, color: hex(s.color), size: px(s.fontSize) * 0.75 });
  };
  const tableOf = (el: HTMLTableElement): Block | null => {
    const lines = Array.from(el.rows).filter((r) => !hidden(r) && r.closest("table") === el), rows: Cell[][] = [], widths: number[] = [];
    let border = false, headRows = 0, atHead = true;
    lines.forEach((r) => {
      const cells = Array.from(r.cells).filter((c) => !hidden(c));
      if (!cells.length) return;
      const head = cells.every((c) => c.tagName === "TH") || r.parentElement?.tagName === "THEAD";
      if (head && atHead) headRows += 1; else atHead = false;
      rows.push(cells.map((c) => {
        const frame = sides(c).some(Boolean); if (frame) border = true;
        return { blocks: walk(c), span: Math.max(1, c.colSpan), rows: Math.max(1, c.rowSpan), head: head || c.tagName === "TH", fill: hex(css(c).backgroundColor) ?? hex(css(r).backgroundColor) ?? (r.parentElement ? hex(css(r.parentElement).backgroundColor) : undefined), border: frame, width: c.getBoundingClientRect().width };
      }));
    });
    if (!rows.length) return null;
    // the widths of single columns, from the first line in which each stands alone
    const taken: number[] = [];
    rows.forEach((cells) => { let at = 0; const now = taken.map((n) => n); cells.forEach((c) => { while ((now[at] ?? 0) > 0) at += 1; if (c.span === 1 && !widths[at]) widths[at] = c.width; for (let k = 0; k < c.span; k += 1) { if (c.rows > 1) taken[at + k] = c.rows; widths[at + k] ??= 0; } at += c.span; }); for (let k = 0; k < taken.length; k += 1) if (taken[k] > 0) taken[k] -= 1; });
    return { kind: "table", rows, widths: Array.from(widths, (w) => w || 40), border, headRows: headRows === rows.length ? 0 : headRows };
  };

  function walk(el: Element): Block[] {
    const out: Block[] = []; let runs: Run[] = [];
    const flush = () => {
      while (runs.length && !runs.at(-1)!.text.trim()) runs.pop();
      if (runs.length) { runs[runs.length - 1].text = runs.at(-1)!.text.replace(/\s+$/, ""); const [top, , , left] = sides(el); out.push({ kind: "text", runs, align: align(el), ...(top && !left && !["TD", "TH"].includes(el.tagName) ? { line: true } : {}) }); }
      runs = [];
    };
    const kids = Array.from(el.children).filter((k) => !hidden(k) && !inline(k) && k.tagName !== "BR" && css(k).position !== "fixed");
    const loose = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue!.trim());
    // things standing side by side (cards, columns, signatures) become one line of cells
    if (kids.length > 1 && !loose && !["TABLE", "THEAD", "TBODY", "TR"].includes(el.tagName) && /flex|grid|block/.test(css(el).display)) {
      const boxes = kids.map((k) => ({ k, r: k.getBoundingClientRect() })).filter((x) => x.r.width > 1 && x.r.height > 1), lines: (typeof boxes)[] = [];
      for (const b of boxes) { const last = lines.at(-1), p = last?.at(-1); if (p && b.r.top < p.r.bottom - 2 && (b.r.left >= p.r.right - 2 || b.r.right <= p.r.left + 2)) last!.push(b); else lines.push([b]); }
      if (lines.some((l) => l.length > 1)) {
        for (const l of lines) {
          if (l.length === 1) { out.push(...one(l[0].k)); continue; }
          const cells = l.map(({ k, r }) => ({ blocks: one(k), span: 1, rows: 1, fill: hex(css(k).backgroundColor), border: framed(k), width: r.width })).filter((c) => c.blocks.length);
          if (cells.length > 1) out.push({ kind: "row", cells }); else if (cells.length) out.push(...cells[0].blocks);
        }
        return out;
      }
    }
    const each = (node: Node) => {
      if (node.nodeType === 3) { run(node as Text, runs); return; }
      if (node.nodeType !== 1) return;
      const k = node as Element;
      if (k.tagName === "BR") { if (runs.length) runs.push({ ...runs.at(-1)!, text: "\n" }); return; }
      if (hidden(k)) return;
      if (inline(k) && !k.querySelector("table,img,svg,canvas")) { k.childNodes.forEach(each); return; }
      flush(); out.push(...one(k));
    };
    el.childNodes.forEach(each); flush();
    return out;
  }
  function one(k: Element): Block[] {
    const picture = seen.get(k);
    if (picture) return [{ kind: "picture", picture, align: k.parentElement ? align(k.parentElement) : "start" }];
    if (["IMG", "svg", "CANVAS", "IFRAME"].includes(k.tagName)) return [];
    if (k.tagName === "TABLE") { const x = tableOf(k as HTMLTableElement); return x ? [x] : []; }
    const inner = walk(k);
    return [...(cut(k, "breakBefore") ? [{ kind: "break" } as Block] : []), ...inner, ...(cut(k, "breakAfter") ? [{ kind: "break" } as Block] : [])];
  }
  const all = walk(root);
  // no empty page at either end, and never two breaks in a row
  return all.filter((b, i) => b.kind !== "break" || (i > 0 && i < all.length - 1 && all[i - 1].kind !== "break" && all.slice(0, i).some((x) => x.kind !== "break") && all.slice(i).some((x) => x.kind !== "break")));
}

/** The words of blocks, one line for each block. */
export const plain = (blocks: readonly Block[]): string => blocks.map((b) => (b.kind === "text" ? b.runs.map((r) => r.text).join("") : b.kind === "row" ? b.cells.map((c) => plain(c.blocks).replace(/\s*\n\s*/g, " ")).filter(Boolean).join("   ") : b.kind === "table" ? b.rows.map((r) => r.map((c) => plain(c.blocks).replace(/\n/g, " ")).join("   ")).join("\n") : "")).filter((x) => x.trim()).join("\n").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\u00a0/g, " ").trim();
/** The number in a cell, with its currency kept as the format. Codes, phone and account numbers stay as they are written. */
export function numberOf(text: string): { value: number; format: string } | null {
  const m = /^([-−]?)(\d{1,3}(?:,\d{3})+|\d{1,11})(\.\d{1,6})?(?: ([A-Z]{3}|kg|%|Dr|Cr|DR|CR))?$/.exec(text.trim());
  if (!m || (/^0\d/.test(m[2]) && !m[2].includes(","))) return null;
  const digits = m[3] ? m[3].length - 1 : 0, unit = m[4];
  if (unit === "%") return null;
  const value = Number(`${m[1] ? "-" : ""}${m[2].replace(/,/g, "")}${m[3] ?? ""}`);
  return { value, format: `${m[2].includes(",") || digits ? "#,##0" : "0"}${digits ? `.${"0".repeat(digits)}` : ""}${unit ? ` "${unit}"` : ""}` };
}
