"use client";

/**
 * The table of the P/S General Transfer Journal in the owner's design of 31 Dec 2026 / 1 Jan 2027: one full-line table that fits the page,
 * its own colour for Super Admin, Country Admin and Branch, and one "Next" column for every kind of expense bill that was added to a load.
 * Display only: rows, rules and actions are the journal's own.
 */
import type { ReactNode } from "react";
import type { RegisterLevel } from "@/components/registers/register-chrome";
import type { Column, Line, Row as CheckRow } from "@/lib/bill-check/sections";
import { laneBillsOf, isSalesLane, type LaneExpenseBill, type Tf } from "./transfer-journal-parts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lane rows are the API's loose JSON, same as the journal view
type Row = Record<string, any>;
export const JOURNAL_HEAD: Record<RegisterLevel, string> = { super: "#1b2660", country: "#0b4a55", branch: "#43285e" };
const two = (v: unknown) => (Number(v) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v: unknown) => (v ? String(v).slice(0, 10) : "\u2014");
const bold = (t: unknown, more: Partial<Line> = {}): Line => ({ t: t ? String(t) : "\u2014", bold: true, ...more });
const soft = (t: unknown): Line[] => (t ? [{ t: String(t), muted: true }] : []);

/** A type named in Settings has its own column; the built-in ones go by their kind. */
export const nextKey = (b: LaneExpenseBill) => (b.label ? `other:${b.label}` : b.kind || "other");
/** The kinds of expense bill used in these rows, in the order they were first added: each becomes a column. */
export function nextKinds(rows: Row[]): string[] {
  const out: string[] = [];
  for (const b of rows.flatMap((r) => (r.mates ?? [r]) as Row[]).flatMap(laneBillsOf).sort((a, b) => String(a.createdAt ?? a.billDate ?? "").localeCompare(String(b.createdAt ?? b.billDate ?? "")))) {
    const k = nextKey(b); if (!out.includes(k)) out.push(k);
  }
  return out;
}
/** A bill shared by the containers of one entry counts once. */
const billsOf = (r: Row, kind: string): LaneExpenseBill[] => [...new Map(((r.mates ?? [r]) as Row[]).flatMap(laneBillsOf).filter((b) => nextKey(b) === kind).map((b) => [b.id, b])).values()];

export function journalColumns(T: Tf, level: RegisterLevel, kinds: string[], kindLabel: (k: string) => string): Column[] {
  return [
    { key: "pick", label: T("select", "Select"), w: 4.6 },
    { key: "bill", label: T("col_bill_entry", "Bill No. \u00b7 Entry"), w: 12 },
    { key: "date", label: `${T("col_date", "Date")} / ${T("col_loading_sno", "Loading S.No.")}`, w: 9.5 },
    { key: "who", label: level === "branch" ? T("col_user", "User") : T("col_branch", "Branch"), w: 8.5 },
    { key: "serials", label: T("col_serials_short", "Serials"), w: 15 },
    { key: "account", label: T("col_account", "Account"), w: 12.5 },
    { key: "goods", label: `${T("col_goods2", "Goods Name")} / ${T("col_goods_sub", "Size \u00b7 Brand")}`, w: 11 },
    { key: "pacc", label: T("col_dr", "Purchase Account"), w: 11, off: true },
    { key: "sacc", label: T("col_cr", "Sales Account"), w: 11, off: true },
    { key: "brand", label: T("col_brand", "Brand"), w: 7, off: true },
    { key: "origin", label: T("col_origin", "Origin"), w: 7, off: true },
    { key: "hs", label: T("col_hs", "HS Code"), w: 7, off: true },
    { key: "qty", label: T("col_qty2", "Qty"), w: 7, num: true },
    { key: "weight", label: `${T("col_weight2", "Gross Wt")} / ${T("col_weight_sub", "Net Wt (kg)")}`, w: 8.5, num: true },
    ...kinds.map((k) => ({ key: `next_${k}`, label: `${T("next_col", "Next")}: ${k.startsWith("other:") ? k.slice(6) : kindLabel(k)}`, w: 9.5, bg: "#eefaf2" })),
    { key: "tx", label: T("col_tx", "Transferred (TX)"), w: 12 },
  ];
}

export function journalRow(r: Row, T: Tf, level: RegisterLevel, kinds: string[], own: { pick: ReactNode; bill: ReactNode; tx: ReactNode; containers: string; /** a unit or country in the viewer's language */ word: (x: string) => string }): CheckRow {
  const sales = isSalesLane(r), serial = (label: string, v: unknown): Line => { const x = v ? String(v) : "\u2014"; return { label, t: x, node: <span className="grid grid-cols-[2.5em_minmax(0,1fr)]" dir="ltr"><span className="mu">{label}</span><b className="font-semibold text-[#0f1b33]" style={{ overflowWrap: "anywhere" }}>{x}</b></span> }; };
  return {
    id: String(r.id),
    cells: [
      [{ t: "", node: own.pick }], [{ t: "", node: own.bill }],
      [bold(day(r.loading_date || r.created_at), { nowrap: true }), ...soft(r.mates ? own.containers : r.loading_record_no || r.container_number || r.bl_number)],
      level === "branch" ? [bold(r.made_by_code || r.made_by), ...soft(r.made_by_code ? r.made_by : "")]
        : level === "super" ? [bold(r.branch_code || r.branch_name, { title: [r.country_name, r.owner_country_branch_name, r.branch_name].filter((x, i, l) => x && l.indexOf(x) === i).join(" \u00b7 ") })] : [bold(r.branch_name)],
      [...(level === "super" ? [serial("SA", r.sa_serial)] : []), ...(level !== "branch" ? [serial("CTY", r.country_serial_no)] : []), serial("BR", r.branch_serial_no), serial("ENT", r.entry_serial_no)],
      [bold(sales ? r.cr_name : r.dr_name), ...soft([sales ? T("col_cr", "Sales Account") : T("col_dr", "Purchase Account"), sales ? r.cr_no : r.dr_no].filter(Boolean).join(" \u00b7 "))],
      [bold(r.goods_name), ...soft([r.goods_size, r.goods_brand].filter(Boolean).join(" \u00b7 "))],
      [bold(r.dr_name), ...soft(r.dr_no)], [bold(r.cr_name), ...soft(r.cr_no)], [bold(r.goods_brand)], [bold(r.goods_origin ? own.word(String(r.goods_origin)) : "")], [bold(r.goods_hs)],
      [bold((Number(r.loaded_quantity) || 0).toLocaleString("en-US")), ...soft(r.unit ? own.word(String(r.unit)) : "")],
      [bold(two(r.gross_weight)), ...soft(two(r.net_weight))],
      ...kinds.map((k) => { const list = billsOf(r, k); return list.length ? list.flatMap((b): Line[] => b.pending ? [{ t: T("bill_added", "Bill added"), bold: true, color: "#0f6a35" }, { t: day(b.createdAt), muted: true, nowrap: true }, { t: T("exb_amount_pending", "Amount pending"), tone: "yellow" }] : [bold(b.serialNo), { t: day(b.billDate ?? b.createdAt), muted: true, nowrap: true }, ...(b.total != null ? [{ t: `${two(b.total)} ${b.currency ?? ""}`.trim(), bold: true, color: "#0f6a35" }] : [])]) : [{ t: "\u2014" }]; }),
      [{ t: "", node: own.tx }],
    ],
  };
}
