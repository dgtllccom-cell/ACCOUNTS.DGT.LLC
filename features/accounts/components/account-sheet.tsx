"use client";

/**
 * One look for the two reports of the account form (owner, 2 Jan 2027): the live report beside the steps and the full View in the last step.
 * A dark heading with the name, the main numbers in one strip, then flat parts divided by lines (no boxes inside boxes, no cut-off text).
 */
import type { CSSProperties, ReactNode } from "react";
import { PencilLine, type LucideIcon } from "lucide-react";

export const ACCOUNT_SHEET_CSS = `
.acs{--line:#d3dbe7;--mut:#4a5a73;--ink:#0f1b33;overflow:hidden;border:1px solid #b9c6d9;border-radius:16px;background:#fff;color:var(--ink);font-size:13px;line-height:19px;box-shadow:0 22px 44px -28px rgba(11,42,87,.55)}.acs :is(h2,h3,p,dl,dd){margin:0}
.acs .top{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:12px 14px;padding:16px 18px;background:linear-gradient(115deg,#0b2347 0%,#173a86 62%,#2456c8 100%);color:#fff}.acs .top::after{content:"";position:absolute;inset:auto 0 0 0;height:3px;background:linear-gradient(90deg,#e0b04a,#f6dc97 50%,#e0b04a)}
.acs .av{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:13px;background:#fff;color:#173a86;font-size:17px;font-weight:800;letter-spacing:.02em}.acs .av svg{width:22px;height:22px}
.acs .nm{flex:1 1 150px;min-width:0}.acs .nm h2{color:#fff!important;font-size:17px;line-height:23px;font-weight:700;overflow-wrap:anywhere}.acs .nm p{color:#d5e1fa;font-size:12.5px;line-height:18px;overflow-wrap:anywhere}
.acs .pill{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:99px;background:#fff;color:#0d5132;font-size:12px;font-weight:700;white-space:nowrap}.acs .pill i{width:7px;height:7px;border-radius:50%;background:#16a34a}
.acs .end{text-align:end}.acs .end b{display:block;margin-bottom:4px;font-size:14px;font-weight:600;overflow-wrap:anywhere}
.acs .strip{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));background:#f0f4fc;border-bottom:1px solid var(--line)}.acs .strip>div{padding:10px 16px;border-inline-start:1px solid var(--line)}.acs .strip>div:first-child{border-inline-start:0}.acs .strip span{display:block;color:var(--mut);font-size:12px;line-height:17px}.acs .strip b{display:block;color:#173a86;font-size:14.5px;line-height:21px;font-weight:700;overflow-wrap:anywhere}
.acs .pt{min-width:0;padding:13px 18px 15px;border-top:1px solid var(--line)}.acs .strip+.pt{border-top:0}
.acs .pt>h3{display:flex;align-items:center;gap:9px;min-height:30px;margin-bottom:7px;color:var(--c);font-size:14px;line-height:19px;font-weight:700}.acs .pt>h3>i{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:var(--c);color:#fff}.acs .pt>h3>span{min-width:0;overflow-wrap:anywhere}.acs .pt>h3>em{color:var(--mut);font-size:12px;font-style:normal;font-weight:500}
.acs .ed{display:inline-flex;align-items:center;gap:5px;min-height:28px!important;margin-inline-start:auto;padding:1px 10px;border:1px solid #b5c4de;border-radius:99px;background:#fff;color:#173a86;font-size:12px;font-weight:600;white-space:nowrap}.acs .ed:hover{background:#173a86;border-color:#173a86;color:#fff}
.acs .ce{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 18px}.acs .ce>div{min-width:0;padding:6px 0;border-bottom:1px solid #e3e9f2}.acs .ce>.w{grid-column:1/-1}.acs .ce dt{color:var(--mut);font-size:12px;line-height:18px}.acs .ce dd{font-size:13px;font-weight:600;line-height:20px;overflow-wrap:anywhere}.acs dd.no{color:#8391a7;font-weight:400}
.acs .row{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));border-top:1px solid var(--line)}.acs .strip+.row{border-top:0}.acs .row>.pt{border-top:0;border-inline-start:1px solid var(--line)}.acs .row>.pt:first-child{border-inline-start:0}
.acs .li>div{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid #e3e9f2}.acs .li>div:last-child{border:0}.acs .li dt{flex:none;max-width:48%;color:var(--mut)}.acs .li dd{min-width:0;font-weight:600;text-align:end;overflow-wrap:anywhere}
.acs .tw{overflow-x:auto;border:1px solid #9fb0c6;border-radius:9px}.acs .tw table{width:100%;border-collapse:collapse}.acs .tw th{padding:7px 10px;background:#173a86!important;color:#fff!important;font-size:12.5px;line-height:17px;font-weight:600;text-align:start!important;text-transform:none;letter-spacing:0;white-space:normal!important;border-inline-start:1px solid rgba(255,255,255,.3)}.acs .tw td{padding:8px 10px;border-top:1px solid #c9d3e1;border-inline-start:1px solid #c9d3e1;vertical-align:top;overflow-wrap:anywhere;font-size:13px}.acs .tw tbody tr:nth-child(even) td{background:#f6f9fe}.acs .tw :is(th,td):first-child{border-inline-start:0;width:1%}.acs .tw td b{font-weight:600}.acs .tw td small{display:block;color:var(--mut);font-size:12px}
.acs .nl{color:var(--mut)}
.acs.big .top{padding:20px 24px}.acs.big .av{width:58px;height:58px;border-radius:16px;font-size:21px}.acs.big .nm h2{font-size:23px;line-height:30px}.acs.big .strip>div{padding:12px 24px}.acs.big .strip b{font-size:16px;line-height:23px}.acs.big .pt{padding:16px 24px 18px}
.dark .acs{--line:#2c3a52;--mut:#a9b7cd;--ink:#eef3fb;background:#0f172a;border-color:#2c3a52}.dark .acs .strip{background:#16213a}.dark .acs .strip b{color:#a9c4ff}.dark .acs .pt>h3{color:#dbe6fb}.dark .acs :is(.ce,.li)>div{border-color:#26334a}.dark .acs .ed{background:transparent;color:#cfe0ff;border-color:#4a5f86}.dark .acs .tw tbody tr:nth-child(even) td{background:#16213a}
.acs[dir=rtl] .ce dt,[dir=rtl] .acs .ce dt{line-height:22px}[dir=rtl] .acs .ce dd{line-height:23px}[dir=rtl] .acs .nm p{line-height:23px}[dir=rtl] .acs .strip span{line-height:22px}
@media(max-width:900px){.acs .row{grid-template-columns:minmax(0,1fr)}.acs .row>.pt{border-inline-start:0;border-top:1px solid var(--line)}.acs .row>.pt:first-child{border-top:0}}
@media(max-width:560px){.acs.big .top,.acs .top{padding:15px 14px}.acs.big .nm h2{font-size:19px;line-height:26px}.acs .end{text-align:start}.acs .strip{grid-template-columns:repeat(2,minmax(0,1fr))}.acs.big .strip>div,.acs .strip>div{padding:9px 14px}.acs .strip>div:nth-child(odd){border-inline-start:0}.acs .strip>div:nth-child(n+3){border-top:1px solid var(--line)}.acs.big .pt,.acs .pt{padding:13px 14px 14px}.acs .tw thead{display:none}.acs .tw :is(table,tbody,tr,td){display:block;width:auto!important}.acs .tw tr{margin:0!important;padding:6px 10px;border:0!important;border-top:1px solid #9fb0c6!important;border-radius:0!important;box-shadow:none!important}.acs .tw tr:first-child{border:0!important}.acs .tw td{display:flex;justify-content:space-between;gap:12px;padding:3px 0;border:0;text-align:end!important;background:none!important}.acs .tw td::before{content:attr(data-l);flex:none;color:var(--mut);text-align:start}.acs .tw td>span{min-width:0}}
`;

/** [label, value, over the whole width?, a code or number that always reads left to right?] */
export type SheetRow = [label: string, value: string | null | undefined, wide?: boolean, ltr?: boolean];
const empty = (v?: string | null) => !v || v === "-" || v === "—";

export function SheetRows({ rows, list }: { rows: SheetRow[]; list?: boolean }) {
  return <dl className={list ? "li" : "ce"}>{rows.map(([k, v, wide, ltr]) => <div key={k} className={wide ? "w" : undefined}><dt>{k}</dt><dd className={empty(v) ? "no" : undefined}>{empty(v) ? "—" : <bdi dir={ltr ? "ltr" : undefined}>{v}</bdi>}</dd></div>)}</dl>;
}

export function SheetPart({ color, icon: Icon, title, note, editLabel, onEdit, children }: { color: string; icon: LucideIcon; title: string; note?: string; editLabel?: string; onEdit?: () => void; children: ReactNode }) {
  return (
    <section className="pt" style={{ "--c": color } as CSSProperties}>
      <h3><i><Icon className="h-4 w-4" aria-hidden /></i><span>{title}</span>{note ? <em>{note}</em> : null}
        {onEdit ? <button type="button" className="ed" onClick={onEdit}><PencilLine className="h-3.5 w-3.5" aria-hidden />{editLabel}</button> : null}</h3>
      {children}
    </section>
  );
}

export function SheetStrip({ items }: { items: [string, string | null | undefined][] }) {
  return <div className="strip" style={{ "--n": items.length } as CSSProperties}>{items.map(([k, v]) => <div key={k}><span>{k}</span><b><bdi dir="ltr">{v || "—"}</bdi></b></div>)}</div>;
}

/** The first letters of the account's name, for the heading. */
export const sheetInitials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((x) => Array.from(x)[0] ?? "").join("").toUpperCase();
