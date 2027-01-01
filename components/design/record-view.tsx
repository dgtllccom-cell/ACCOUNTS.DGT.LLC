"use client";

/**
 * One record, opened full (owner, approved demo of 28-Dec-2026): a dark bar with Print and PDF, the record on a white sheet — four
 * coloured cards, the goods table, three small reports, more tables — and on the side what to show and what to leave out.
 * Used by the booking transfer, the bill payment, Port Stock, the stock bill and the local purchase papers. It only shows; the one
 * button that writes is given by the screen (`action`).
 */
import "./record-view.css";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printRecord, type RecordBar, type RecordCard, type RecordCell, type RecordReport, type RecordRow, type RecordScope, type RecordSection, type RecordTable, type RecordView } from "@/lib/reports/record-print";

export type { RecordBar, RecordCard, RecordCell, RecordReport, RecordRow, RecordScope, RecordSection, RecordTable, RecordView };
export type RecordSide = {
  title: string; say: string; rows: readonly RecordRow[]; log?: ReadonlyArray<readonly [what: string, when: string]>;
  /** owner 31-Dec-2026 (verification panel): the checks before transfer, the DR / CR the transfer writes, and the total */
  steps?: ReadonlyArray<readonly [label: string, ok: boolean]>;
  entries?: ReadonlyArray<{ tag: "DR" | "CR"; name: string; code?: string | null; amount: string }>;
  total?: { label: string; value: string; under?: string };
};

const IC = { load: "M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", pay: "M3 6h18v13H3zM3 10h18M7 15h4", stock: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8" };
export const RecordIcon = ({ name }: { name: keyof typeof IC }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={IC[name]} /></svg>;

/** figures, dates and serial numbers read left to right and stay on one line, also inside Urdu */
const word = (x: string | number | null | undefined) => {
  const v = x == null || x === "" ? "—" : String(x);
  return /[\u0600-\u06ff]/.test(v) || (/\s/.test(v) && !/^[\d-]+, [\d:]+$/.test(v)) ? <bdi>{v}</bdi> : <bdi dir="ltr" style={{ whiteSpace: v.length < 22 ? "nowrap" : undefined }}>{v}</bdi>;
};
export function RecordCellView({ v }: { v: RecordCell | React.ReactElement }) {
  if (React.isValidElement(v)) return v;
  if (Array.isArray(v)) return <><b>{word(v[0])}</b>{v.slice(1).filter((x) => x != null && x !== "").map((x, i) => <small key={i}>{word(x)}</small>)}</>;
  if (v && typeof v === "object" && "pairs" in v) return <span className="prs">{v.pairs.map(([k, x]) => <span key={k}><i>{k}</i><b><bdi>{x}</bdi></b></span>)}</span>;
  if (v && typeof v === "object") return <span className={`tg ${(v as { c?: string }).c ?? ""}`}>{(v as { tag: string }).tag}</span>;
  return v === "" ? null : word(v as string);
}
export function RecordTableView({ t, extra, testId }: { t: RecordTable; /** a last column for the screen only (buttons) */ extra?: { label: string; cell: (row: number) => React.ReactNode }; testId?: string }) {
  return <div className="tw"><table data-no-cards data-testid={testId}><thead><tr>{t.cols.map(([l, end], i) => <th key={i} className={end ? "r" : ""}>{l}</th>)}{extra && <th>{extra.label}</th>}</tr></thead>
    <tbody>{t.rows.length ? t.rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={t.cols[k]?.[1] ? "r" : ""}><RecordCellView v={v} /></td>)}{extra && <td>{extra.cell(i)}</td>}</tr>) : <tr><td colSpan={t.cols.length + (extra ? 1 : 0)}>{t.empty ?? "—"}</td></tr>}</tbody>
    {t.foot && <tfoot><tr>{t.foot.map((v, k) => <td key={k} className={t.cols[k]?.[1] ? "r" : ""}><b><bdi>{v}</bdi></b></td>)}{extra && <td />}</tr></tfoot>}</table></div>;
}
const Bar = ({ b }: { b: RecordBar }) => <div className="br"><div>{b.map(([l, w, c]) => <i key={l} style={{ width: `${Math.max(0, Math.min(100, w))}%`, background: c }} />)}</div>{b.map(([l, , c, x]) => <span key={l}><u style={{ background: c }} />{l} <b><bdi dir="ltr">{x}</bdi></b></span>)}</div>;
const Rows = ({ r }: { r: readonly RecordRow[] }) => <>{r.map(([k, x], i) => <div className="kv2" key={k + i}><span>{k}</span><b>{word(x)}</b></div>)}</>;
export const RecordCards = ({ cards, className }: { cards: readonly RecordCard[]; className?: string }) => <div className={`c3v ${cards.filter((c) => !c.wide).length > 3 ? "c4v" : ""} ${className ?? ""}`} data-testid="record-cards">{cards.map((c) => c.wide ? (
  <div key={c.title} className={`cv wide ${c.c ?? ""}`}><header>{c.title}</header><div className="wtp"><div className="mn1"><b>{word(c.main)}</b><small>{c.under ? <bdi>{c.under}</bdi> : null}</small></div>{c.bar && <Bar b={c.bar} />}</div><div className="wrw">{c.rows.map(([k, x], i) => <div key={k + i}><span>{k}</span><b>{word(x)}</b></div>)}</div></div>
) : (
  <div key={c.title} className={`cv ${c.c ?? ""}`}><header>{c.tag && <i>{c.tag}</i>}{c.title}</header>{c.main && <div className="mn1"><b>{word(c.main)}</b><small>{c.under ? <bdi>{c.under}</bdi> : null}</small></div>}<div className="rws"><Rows r={c.rows} /></div>{c.bar && <Bar b={c.bar} />}</div>))}</div>;
const Reports = ({ list }: { list: readonly RecordReport[] }) => <div className="r3v">{list.map((g) => <section key={g.key} className={`rp ${g.ic ?? "stock"}`}><header><RecordIcon name={g.ic ?? "stock"} />{g.title}</header><div className="rb">{g.legs.map(([h, rows], i) => <div key={i} className={h ? "leg" : ""}>{h && <h3>{h}</h3>}<Rows r={rows} /></div>)}{g.bar && <Bar b={g.bar} />}{g.note && <p><b>{g.noteTitle}</b><bdi>{g.note}</bdi></p>}</div></section>)}</div>;
const SideBox = ({ side, ok, cls, history, action }: { side: RecordSide; ok?: boolean; cls?: string; history: string; action?: React.ReactNode }) => <div className={`sdp ${cls ?? ""} ${ok ? "ok" : ""}`}><h2>{side.title}</h2><p>{side.say}</p>
  {side.steps && side.steps.length > 0 && <ol className="vstp" data-testid="record-steps">{side.steps.map(([l, done], i) => <li key={l} className={done ? "ok" : ""}><i>{done ? "✓" : i + 1}</i><span>{l}</span></li>)}</ol>}
  {side.entries && side.entries.length > 0 && <div className="vent" data-testid="record-entries">{side.entries.map((e) => <div key={e.tag} className={e.tag.toLowerCase()}><i>{e.tag}</i><span><b><bdi>{e.name}</bdi></b>{e.code ? <small><bdi dir="ltr">{e.code}</bdi></small> : null}</span><em><bdi dir="ltr">{e.amount}</bdi></em></div>)}</div>}
  {side.total && <div className="vtot"><span>{side.total.label}</span><b><bdi dir="ltr">{side.total.value}</bdi></b>{side.total.under && <small><bdi dir="ltr">{side.total.under}</bdi></small>}</div>}
  {action && <div className="vact">{action}</div>}
  <section>{side.rows.map(([k, x]) => <div key={k}><span>{k}</span><b>{word(x)}</b></div>)}</section>{side.log && side.log.length > 0 && <><h2 style={{ margin: "14px 0 4px" }}>{history}</h2><section>{side.log.map(([k, x], i) => <div key={i}><b><bdi>{k}</bdi></b><span><bdi>{x}</bdi></span></div>)}</section></>}</div>;

export function RecordSectionView({ s, extra }: { s: RecordSection; extra?: React.ComponentProps<typeof RecordTableView>["extra"] }) {
  if ("cards" in s) return <RecordCards cards={s.cards} />;
  if ("reports" in s) return <Reports list={s.reports} />;
  return <section className={`sc ${s.done ? "done" : ""}`} data-testid={`record-${s.key}`}><h2>{s.title}{s.tag && <> <RecordCellView v={s.tag} /></>}</h2>{"text" in s ? <p className="txt"><bdi>{s.text}</bdi></p> : <RecordTableView t={s.table} extra={extra} />}</section>;
}

export function RecordWindow({ lang, view: v, side, onClose, action, children, extras, scope, formKey, onPrint, menu, compact, busy, notice, testId, closeTestId }: {
  lang: string; view: RecordView; side?: RecordSide | null; onClose: () => void; /** the button that writes, or a mark that it is done */ action?: React.ReactNode;
  /** under the record, such as an entry form */ children?: React.ReactNode; /** screen-only last column of a table, by section key */ extras?: Record<string, React.ComponentProps<typeof RecordTableView>["extra"]>;
  scope?: RecordScope | null; formKey: string; /** the screen's own paper instead of this view */ onPrint?: () => void; /** in place of the Print / PDF button, at the end of the bar */ menu?: React.ReactNode; /** smaller letters and closer lines */ compact?: boolean; busy?: boolean; /** on top of the record: errors, what is missing */ notice?: React.ReactNode; testId?: string; closeTestId?: string;
}) {
  const s = useErpScreen("rv", lang);
  const [off, setOff] = useState<Record<string, boolean>>({}), [short, setShort] = useState(false), [zoom, setZoom] = useState(1), [open, setOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1280);
  const root = useRef<HTMLDivElement>(null), closing = useRef(onClose), held = useRef(busy);
  closing.current = onClose; held.current = busy;
  useEffect(() => {
    const before = document.body.style.overflow, from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden"; root.current?.querySelector<HTMLElement>("header button")?.focus();
    // a print preview or a picker on top of this window closes first
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !held.current && root.current?.contains(document.activeElement)) closing.current(); };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", key); from?.focus?.(); };
  }, []);
  const parts = v.sections.flatMap((x) => ("reports" in x ? x.reports.map((r) => ({ key: r.key, title: r.title, extra: x.extra })) : [{ key: x.key, title: x.title, extra: x.extra }]));
  const shown = v.sections.map((x) => ("reports" in x ? { ...x, reports: x.reports.filter((r) => !off[r.key]) } : x)).filter((x) => !off[x.key] && !(short && x.extra) && !("reports" in x && !x.reports.length));
  const print = onPrint ?? (() => void printRecord({ view: v, sections: shown, lang: s.lang, formKey, scope }));
  if (typeof document === "undefined") return null;
  return createPortal(
    <div ref={root} className={`rv fw print:hidden ${compact ? "cmp" : ""}`} role="dialog" aria-modal="true" aria-label={`${v.title} ${v.no}`} dir={s.dir} data-testid={testId ?? "record-window"}>
      <header>
        <button type="button" className="fk" data-testid={closeTestId} disabled={busy} onClick={onClose} aria-label={s.t("close", "Close")}>{compact ? <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M2 2l10 10M12 2L2 12" /></svg> : "✕"}</button><h1>{v.title} · <bdi dir="ltr">{v.no}</bdi></h1><span style={{ flex: 1 }} />
        <div className="zm"><button type="button" className="fk" aria-label={s.t("smaller", "Smaller")} onClick={() => setZoom((x) => Math.max(0.6, +(x - 0.1).toFixed(1)))}>−</button><bdi dir="ltr">{Math.round(zoom * 100)}%</bdi><button type="button" className="fk" aria-label={s.t("larger", "Larger")} onClick={() => setZoom((x) => Math.min(1.6, +(x + 0.1).toFixed(1)))}>+</button></div>
        <button type="button" className="fk" aria-expanded={open} onClick={() => setOpen(!open)}>{s.t("show_hide", "Show / hide")}</button>{!menu && <button type="button" className="fk" data-testid="record-print" onClick={print}>{s.t("print_pdf", "Print / PDF")}</button>}{!(open && side) && action}{menu}
      </header>
      <div className={`fb ${open ? "" : "no"}`}><div className="fs"><div className={`sheet ${short ? "sh" : ""}`} style={zoom === 1 ? undefined : { zoom }}>
        <div className="hd"><div><h2>{v.title}</h2><p><bdi dir="ltr">{v.no}</bdi>{v.sub ? <> · <bdi>{v.sub}</bdi></> : null}</p></div><span className={`st ${v.ok ? "ok" : ""}`}>{v.status}</span></div>
        {notice}
        {shown.map((x) => <React.Fragment key={x.key}>{x.key === "post" && side && <SideBox side={side} ok={v.ok} cls="inl" history={s.t("history", "History")} />}<RecordSectionView s={x} extra={extras?.[x.key]} /></React.Fragment>)}
        {children}
      </div></div>
      {open && <aside className="fo">{side && <SideBox side={side} ok={v.ok} history={s.t("history", "History")} action={action} />}{!side && !compact && action && <div className="vact">{action}</div>}<h2>{s.t("how_much", "How much to show")}</h2><div className="two"><button type="button" className={`fk ${short ? "" : "pr"}`} aria-pressed={!short} onClick={() => setShort(false)}>{s.t("full", "Full")}</button><button type="button" className={`fk ${short ? "pr" : ""}`} aria-pressed={short} onClick={() => setShort(true)}>{s.t("short", "Short")}</button></div>
        <h2>{s.t("what", "What to show")}</h2>{parts.map((x) => <label key={x.key}><input type="checkbox" disabled={short && x.extra} checked={!off[x.key] && !(short && x.extra)} onChange={(e) => setOff((o) => ({ ...o, [x.key]: !e.target.checked }))} />{x.title}</label>)}</aside>}</div>
    </div>, document.body);
}

/** The words every record window shares, so that a figure is written the same way on each of them. */
export const recordQty = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const recordMoney = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const recordDay = (v: unknown) => { const x = String(v ?? ""); return /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10).split("-").reverse().join("-") : x; };
