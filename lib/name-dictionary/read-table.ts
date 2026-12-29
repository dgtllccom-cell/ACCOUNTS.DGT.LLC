/**
 * Read a dictionary / lookup-examples file (CSV or XLSX) into { headers, records }.
 * CSV parsing is dependency-free (RFC 4180 quotes, BOM, CRLF); XLSX uses exceljs (already a dependency), loaded lazily.
 */

export type Table = { headers: string[]; records: Array<Record<string, string>>; sheet?: string };

export function parseCsv(text: string): Table {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  const headers = (rows.shift() ?? []).map((h) => h.trim());
  const records = rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  return { headers, records };
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    const v = value as { text?: string; richText?: Array<{ text: string }>; result?: unknown };
    if (Array.isArray(v.richText)) return v.richText.map((p) => p.text).join("");
    if (typeof v.text === "string") return v.text;
    if (v.result !== undefined) return String(v.result);
  }
  return String(value);
}

/** Pick the header row: the first row with at least three filled cells (title rows above it are skipped). */
function toTable(rows: string[][], sheet?: string): Table {
  const h = rows.findIndex((r) => r.filter((c) => c.trim()).length >= 3);
  if (h < 0) return { sheet, headers: [], records: [] };
  const raw = rows[h].map((c) => c.trim());
  const keep = raw.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
  const headers = keep.map((i) => raw[i]);
  const records = rows.slice(h + 1)
    .filter((r) => keep.some((i) => (r[i] ?? "").trim()))
    .map((r) => Object.fromEntries(keep.map((i, k) => [headers[k], (r[i] ?? "").trim()])));
  return { sheet, headers, records };
}

const xmlText = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

/** Minimal XLSX reader (jszip, shipped with exceljs) for workbooks exceljs cannot open (e.g. non-standard zip order). */
async function parseXlsxRaw(buffer: ArrayBuffer | Uint8Array): Promise<Table[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  // element prefixes ("<x:row>") are dropped so one set of patterns reads every writer's output
  const read = async (p: string) => ((await zip.file(p)?.async("string")) ?? "").replace(/<(\/?)[A-Za-z][\w.-]*:/g, "<$1");
  const shared = [...(await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1]));
  const rels = new Map([...(await read("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1] ?? ""; const target = /Target="([^"]+)"/.exec(m[0])?.[1] ?? "";
    return [id, target.startsWith("/") ? target.slice(1) : `xl/${target}`];
  }));
  const out: Table[] = [];
  for (const m of (await read("xl/workbook.xml")).matchAll(/<sheet\b[^>]*>/g)) {
    const name = xmlText(/name="([^"]+)"/.exec(m[0])?.[1] ?? "");
    const rid = /r:id="([^"]+)"/.exec(m[0])?.[1] ?? "";
    const xml = await read(rels.get(rid) ?? "");
    const rows: string[][] = [];
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row: string[] = [];
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1]; const body = cm[2] ?? "";
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const t = /t="([^"]+)"/.exec(attrs)?.[1];
        let v = "";
        if (t === "inlineStr") v = xmlText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "");
        else { const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ""; v = t === "s" ? shared[Number(raw)] ?? "" : xmlText(raw); }
        const idx = ref ? colIndex(ref) : row.length;
        row[idx] = v;
      }
      rows.push(Array.from(row, (c) => c ?? ""));
    }
    out.push(toTable(rows, name));
  }
  return out;
}

/** Read every worksheet of an XLSX workbook (header row = first row with three or more filled cells). */
export async function parseXlsx(buffer: ArrayBuffer | Uint8Array): Promise<Table[]> {
  try {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const out: Table[] = [];
    wb.eachSheet((ws) => {
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: true }, (r) => { rows.push((r.values as unknown[]).slice(1).map((v) => cellText(v))); });
      out.push(toTable(rows, ws.name));
    });
    if (out.some((t) => t.records.length)) return out;
    return parseXlsxRaw(buffer);
  } catch {
    return parseXlsxRaw(buffer);
  }
}

export async function readTableFile(fileName: string, data: ArrayBuffer | Uint8Array): Promise<Table[]> {
  if (/\.xlsx$/i.test(fileName)) return parseXlsx(data);
  return [parseCsv(new TextDecoder("utf-8").decode(data))];
}
