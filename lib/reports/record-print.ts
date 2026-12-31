/** Prints a record window (components/design/record-view.tsx) exactly as it is shown: its cards, tables and reports, on the company's own paper. */
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, leaveOutParts, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign } from "@/lib/print-templates/form-design";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import type { PrintLang } from "@/lib/print-templates/types";
import { currentFormDesign } from "@/features/office-studio/use-form-design";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";

/** a figure or word; [main line, small lines…]; or a coloured mark */
export type RecordCell = string | number | null | undefined | ReadonlyArray<string | number | null | undefined> | { tag: string; c?: "g" | "y" | "b" | "x" } | { pairs: ReadonlyArray<readonly [label: string, value: string]> };
export type RecordRow = readonly [label: string, value: string | number | null | undefined];
export type RecordTable = { cols: ReadonlyArray<readonly [label: string, end?: 1]>; rows: ReadonlyArray<readonly RecordCell[]>; foot?: ReadonlyArray<string> | null; empty?: string };
export type RecordCard = { title: string; tag?: "DR" | "CR"; c?: "bl" | "dr" | "cr" | "am"; main?: string; under?: string; rows: readonly RecordRow[]; bar?: RecordBar; /** under the other cards, over the whole width */ wide?: boolean };
export type RecordBar = ReadonlyArray<readonly [label: string, percent: number, colour: string, shown: string]>;
export type RecordReport = { key: string; ic?: "load" | "pay" | "stock"; title: string; legs: ReadonlyArray<readonly [heading: string, rows: readonly RecordRow[]]>; bar?: RecordBar; noteTitle?: string; note?: string };
export type RecordSection = { key: string; title: string; /** left out by "Short" */ extra?: boolean; tag?: { tag: string; c?: "g" | "y" | "b" | "x" }; done?: boolean } & (
  | { cards: readonly RecordCard[] } | { reports: readonly RecordReport[] } | { table: RecordTable } | { text: string });
export type RecordView = { title: string; no: string; sub?: string; status: string; ok?: boolean; sections: readonly RecordSection[] };

const text = (x: unknown) => (x == null || x === "" ? "—" : String(x));
const plain = (x: RecordCell): string => (Array.isArray(x) ? x.filter((v) => v != null && v !== "").join("\n") || "—" : x && typeof x === "object" && "pairs" in x ? x.pairs.map(([k, v]) => `${k} ${v}`).join("\n") : x && typeof x === "object" ? (x as { tag: string }).tag : x === "" ? "" : text(x));

export function recordDocument(v: RecordView, sections: readonly RecordSection[], lang: PrintLang, br: DocumentBranding | null) {
  const cards = sections.flatMap((s) => ("cards" in s ? s.cards : []));
  const pair = (title: string, rows: ReadonlyArray<readonly [string, string]>) => ({ title, columns: [{ key: "k", label: "", width: 40 }, { key: "v", label: "", width: 60 }], rows: rows.map(([k, x]) => ({ k, v: x })) });
  return {
    kind: "commercial-invoice", title: v.title, number: v.no, date: "",
    company: { name: br?.legalName || (br?.entityName && br.entityName !== br.countryName ? br.entityName : "") || "", address: br?.address, phone: br?.phone, email: br?.email, logoUrl: br?.logoUrl },
    parties: cards.map((c) => ({ role: c.tag ? `${c.title} (${c.tag})` : c.title, lines: [c.main, c.under, ...c.rows.map(([k, x]) => `${k}: ${text(x)}`)].filter((x): x is string => Boolean(x)) })),
    fields: [{ label: t(lang, "rv.status" as never, "Status"), value: v.status }], columns: [], rows: [],
    sections: sections.flatMap((s): Array<Record<string, unknown>> => {
      if ("cards" in s) return [];
      if ("text" in s) return [{ title: s.title, columns: [{ key: "v", label: "", width: 100 }], rows: [{ v: s.text }] }];
      if ("reports" in s) return s.reports.map((r) => pair(r.title, [...r.legs.flatMap(([h, rows]) => rows.map(([k, x]) => [h ? `${h}: ${k}` : k, text(x)] as const)), ...(r.note ? [[r.noteTitle ?? "", r.note] as const] : [])]));
      return [{ title: s.title, empty: s.table.empty, columns: s.table.cols.map(([label, end], i) => ({ key: `c${i}`, label, width: label === "#" ? 5 : 20, align: end ? "end" as const : "start" as const })),
        rows: s.table.rows.map((r) => Object.fromEntries(r.map((x, i) => [`c${i}`, plain(x)]))), ...(s.table.foot ? { foot: Object.fromEntries(s.table.foot.map((x, i) => [`c${i}`, x])) } : {}) }];
    }),
    signatures: [["prepared", "Prepared by"], ["checked", "Checked by"], ["approved", "Approved by"]].map(([k, en]) => t(lang, `rv.${k}` as never, en)),
  };
}

export type RecordScope = { countryId?: string | null; countryBranchId?: string | null; cityBranchId?: string | null };
export async function printRecord(o: { view: RecordView; sections: readonly RecordSection[]; lang: string; formKey: string; scope?: RecordScope | null; /** the same record in another language, for the print window's language list */ inLanguage?: (lang: string) => RecordView }) {
  const lang = o.lang as PrintLang, { view: v, sections } = o;
  const [design, br] = await Promise.all([currentFormDesign(o.formKey), o.scope?.countryId ? resolveDocumentBranding(o.scope, lang as never).catch(() => null) : null]);
  const wide = sections.some((s) => "table" in s && s.table.cols.length > 9);
  const make = (p: { lang?: string; orientation?: "portrait" | "landscape"; design?: FormDesign } = {}) => {
    const other = p.lang && p.lang !== lang && o.inLanguage ? o.inLanguage(p.lang) : null, to = (other ? p.lang : lang) as PrintLang;
    const chosen = cleanFormDesign(p.design ?? design) ?? DEFAULT_FORM_DESIGN, d = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
    return withGroupSeal(renderFlowDocument(leaveOutParts(recordDocument(other ?? v, other?.sections ?? sections, to, br) as never, chosen), {
      ...defaultOptions("commercial-invoice", to), textSize: d.textSize ?? 90, design: d.design, accent: d.accent ?? "", pageColour: d.pageColour, paper: d.paper, orientation: p.orientation ?? d.orientation ?? (wide ? "landscape" : "portrait"),
      customWidthMm: d.customWidthMm, customHeightMm: d.customHeightMm, marginMm: designMargin(d), showQr: false,
    } as never, frameCss(d)));
  };
  printStore.openPrint(make(), `${v.title} — ${v.no}`, { lang, formKey: o.formKey, drawsDesign: true, rebuild: (p) => make(p) });
}
