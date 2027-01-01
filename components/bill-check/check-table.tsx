"use client";

/**
 * Full-line table that always fits its place (no sideways sliding), with its own Settings: which columns show, their width and the
 * text size, remembered per user in this browser. Used by Journal Bill Checking and by the four transfer lists. Display only.
 */
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MoreVertical, SlidersHorizontal, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { Cell, Column, Row } from "@/lib/bill-check/sections";

const TAG = { DR: "#1d4ed8", CR: "#14743a" } as const;
const WIDTH = [0.7, 1, 1.45, 2];

export function CellView({ cell, onOpen, href }: { cell: Cell; onOpen?: () => void; href?: string }) {
  return <>{cell.map((l, i) => {
    if (l.node !== undefined) return <Fragment key={i}>{l.node as ReactNode}</Fragment>;
    if (l.bar !== undefined) return <div key={i} className="pb"><i style={{ width: `${Math.max(0, Math.min(100, l.bar))}%` }} /></div>;
    if (l.label) return <span key={i} className="kv"><span>{l.label}</span><b dir="ltr" style={l.color ? { color: l.color } : undefined}>{l.t}</b></span>;
    if (l.tone) return <span key={i} className={`pill ${l.tone}`}><bdi>{l.t}</bdi></span>;
    const text = <bdi>{l.t}</bdi>, open = "cursor-pointer text-start font-semibold text-[#1d4ed8] underline underline-offset-2 hover:text-[#1e3a8a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1d4ed8]";
    return (
      <span key={i} className={`l${l.muted ? " mu" : ""}${l.nowrap ? " nw" : ""}`} title={l.title}>
        {l.tag ? <i className="tag not-italic" style={{ background: TAG[l.tag] }}>{l.tag}</i> : null}
        {l.t ? l.open && href ? <Link href={href as any} className={open}>{text}</Link> : l.open && onOpen ? <button type="button" onClick={onOpen} className={open}>{text}</button> : l.bold ? <b>{text}</b> : text : null}
      </span>
    );
  })}</>;
}

type Saved = { on: Record<string, boolean>; w: Record<string, number>; z: number };
const FRESH: Saved = { on: {}, w: {}, z: 1 };

export function useCheckTable(storageKey: string, columns: Column[]) {
  const key = `erp_jbc:${storageKey}`;
  const [saved, setSaved] = useState<Saved>(FRESH);
  useEffect(() => {
    try { const v = JSON.parse(window.localStorage.getItem(key) || "null"); setSaved(v && typeof v === "object" ? { on: v.on ?? {}, w: v.w ?? {}, z: Number(v.z) || 1 } : FRESH); } catch { setSaved(FRESH); }
  }, [key]);
  const save = useCallback((next: Saved) => { setSaved(next); try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private window */ } }, [key]);
  const isOn = useCallback((c: Column) => saved.on[c.key] ?? !c.off, [saved]);
  const shown = useMemo(() => columns.filter(isOn), [columns, isOn]);
  return { columns, saved, save, isOn, shown };
}
type Prefs = ReturnType<typeof useCheckTable>;

export function TableSettings({ prefs, title, className, testId }: { prefs: Prefs; title: string; className?: string; testId?: string }) {
  const s = useErpScreen("jbc");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const { saved, save, isOn, columns, shown } = prefs, small = "grid h-7 min-w-7 place-items-center rounded-md border border-slate-300 bg-white px-1.5 text-[13px] font-bold text-slate-900 hover:bg-indigo-50 disabled:text-slate-400 disabled:hover:bg-white";
  return (
    <div ref={ref} className="relative print:hidden" dir={s.dir}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid={testId}
        className={className ?? "inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[#8fa0b8] bg-white px-2.5 text-xs font-semibold text-[#1b2660] hover:bg-[#e4e9fb]"}>
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />{s.t("settings", "Settings")}
      </button>
      {open ? (
        <div role="dialog" aria-label={title} className="absolute end-0 top-full z-50 mt-1 w-[min(310px,calc(100vw-1.5rem))] overflow-hidden rounded-[9px] border border-[#8fa0b8] bg-white text-[12.5px] text-slate-900 shadow-[0_10px_28px_rgba(15,27,51,.28)]">
          <div className="flex items-center gap-2 bg-[#1b2660] py-1.5 pe-2 ps-3.5 font-bold text-white"><span className="flex-1">{title}</span>
            <button type="button" aria-label={s.t("close", "Close")} onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-md hover:bg-white/15"><X className="h-4 w-4" aria-hidden /></button></div>
          <div className="flex items-center gap-1.5 border-b border-slate-200 px-3.5 py-2 font-semibold"><span className="flex-1">{s.t("text_size", "Text size")}</span>
            <button type="button" className={small} disabled={saved.z <= 0.8} aria-label={s.t("smaller", "Smaller text")} onClick={() => save({ ...saved, z: Math.round((saved.z - 0.1) * 10) / 10 })}>A−</button>
            <b dir="ltr">{Math.round(saved.z * 100)}%</b>
            <button type="button" className={small} disabled={saved.z >= 1.5} aria-label={s.t("bigger", "Bigger text")} onClick={() => save({ ...saved, z: Math.round((saved.z + 0.1) * 10) / 10 })}>A+</button></div>
          <div className="max-h-[300px] overflow-y-auto">
            {columns.map((c) => {
              const on = isOn(c), w = saved.w[c.key] ?? 0;
              return (
                <div key={c.key} className="flex min-h-[34px] items-center gap-1.5 border-b border-slate-100 pe-2 ps-3.5">
                  <label className="flex min-h-[34px] flex-1 cursor-pointer items-center gap-2 font-medium">
                    <input type="checkbox" className="h-4 w-4 accent-[#1b2660]" checked={on} disabled={on && shown.length === 1} onChange={() => save({ ...saved, on: { ...saved.on, [c.key]: !on } })} />{c.label}
                  </label>
                  {on ? <>
                    <button type="button" className={small} disabled={w <= -1} aria-label={`${s.t("narrower", "Narrower")} ${c.label}`} onClick={() => save({ ...saved, w: { ...saved.w, [c.key]: w - 1 } })}>−</button>
                    <button type="button" className={small} disabled={w >= 2} aria-label={`${s.t("wider", "Wider")} ${c.label}`} onClick={() => save({ ...saved, w: { ...saved.w, [c.key]: w + 1 } })}>+</button>
                  </> : <button type="button" className={small} onClick={() => save({ ...saved, on: { ...saved.on, [c.key]: true } })}>+ {s.t("add", "Add")}</button>}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2"><span className="flex-1 text-[11.5px] text-slate-600" dir="ltr">{shown.length} / {columns.length}</span>
            <button type="button" className={small} onClick={() => save(FRESH)}>{s.t("reset", "Reset")}</button>
            <button type="button" className={small} onClick={() => setOpen(false)}>{s.t("done", "Done")}</button></div>
        </div>
      ) : null}
    </div>
  );
}

/** ⋮ of a row. The menu is placed on the screen, so the table can never cut it off. */
export function RowMenu({ label, items, testId }: { label: string; items: { label: string; onSelect?: () => void; href?: string; icon?: ReactNode; strong?: boolean; testId?: string }[]; testId?: string }) {
  const s = useErpScreen("jbc");
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null), menu = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!at) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    const off = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null); };
    const gone = () => setAt(null);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAt(null); btn.current?.focus(); } };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc); window.addEventListener("scroll", gone, true); window.addEventListener("resize", gone);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", gone, true); window.removeEventListener("resize", gone); };
  }, [at]);
  const toggle = () => {
    if (at) { setAt(null); return; }
    const r = btn.current!.getBoundingClientRect(), h = 38 * items.length + 44, w = 230;
    setAt({ top: r.bottom + h > window.innerHeight && r.top > h ? r.top - h : r.bottom + 4, left: Math.max(8, Math.min(s.isRtl ? r.left : r.right - w, window.innerWidth - w - 8)) });
  };
  const cls = (strong?: boolean) => `flex min-h-[38px] w-full items-center gap-2 border-t border-slate-200 px-4 text-start text-[13px] font-semibold focus-visible:bg-indigo-50 focus-visible:outline-none ${strong ? "bg-[#e8f7ee] text-[#0d5132] hover:bg-[#cdeeda]" : "text-slate-900 hover:bg-indigo-50"}`;
  return <>
    <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={Boolean(at)} aria-label={`${s.t("actions", "Actions")} ${label}`} onClick={toggle} data-testid={testId}
      className="inline-grid h-7 w-7 place-items-center rounded-[7px] border border-[#8fa0b8] bg-white text-[#1b2660] hover:bg-[#e4e9fb]"><MoreVertical className="h-4 w-4" aria-hidden /></button>
    {at ? (
      <div ref={menu} role="menu" dir={s.dir} aria-label={label} style={{ position: "fixed", top: at.top, left: at.left, width: 230 }} className="z-[90] overflow-hidden rounded-[9px] border border-[#8fa0b8] bg-white text-start shadow-[0_10px_28px_rgba(15,27,51,.28)]">
        <div className="bg-[#1b2660] px-4 py-2 text-[13px] font-bold text-white"><bdi>{label}</bdi></div>
        {items.map((x) => x.href
          ? <Link key={x.label} role="menuitem" href={x.href as any} className={cls(x.strong)} data-testid={x.testId}>{x.icon}{x.label}</Link>
          : <button key={x.label} type="button" role="menuitem" className={cls(x.strong)} data-testid={x.testId} onClick={() => { setAt(null); x.onSelect?.(); }}>{x.icon}{x.label}</button>)}
      </div>
    ) : null}
  </>;
}

export function CheckTable({ prefs, head, rows, empty, onOpen, actions, testId, rowTestId, detail }: {
  /** what an opened row shows under it */ detail?: (r: Row) => ReactNode; prefs: Prefs; head: string; rows: Row[]; empty: ReactNode; onOpen?: (r: Row) => void; actions?: (r: Row) => ReactNode; testId?: string; rowTestId?: string | ((r: Row) => string);
}) {
  const s = useErpScreen("jbc");
  const { columns, saved, isOn } = prefs;
  const on = columns.map((c, i) => ({ c, i })).filter(({ c }) => isOn(c));
  const w = (c: Column) => c.w * WIDTH[(saved.w[c.key] ?? 0) + 1], sum = on.reduce((t, { c }) => t + w(c), 0), full = actions ? 94 : 100;
  return (
    <div className="jbc-box" style={{ ["--h" as any]: head, ["--k" as any]: (Math.min(1.5, 100 / sum) * saved.z).toFixed(3), ["--z" as any]: (saved.z * Math.min(1.12, Math.max(1, 95 / sum))).toFixed(3) }}>
      <table className="jbc-t" data-testid={testId}>
        <thead><tr>
          {on.map(({ c }) => <th key={c.key} scope="col" className={c.num ? "num" : undefined} style={{ width: `${((w(c) * full) / sum).toFixed(2)}%` }}>{c.label}</th>)}
          {actions ? <th scope="col" className="act" style={{ width: "6%", fontSize: ".86em" }}>{s.t("actions", "Actions")}</th> : null}
        </tr></thead>
        {rows.length ? <tbody>{rows.map((r, ri) => { const more = detail?.(r); return <Fragment key={r.id ?? ri}>
          <tr data-testid={typeof rowTestId === "function" ? rowTestId(r) : rowTestId}>
            {on.map(({ c, i }) => <td key={c.key} data-l={c.label} className={c.num ? "num" : undefined} style={r.bg || c.bg ? { background: r.bg || c.bg } : undefined}><div><CellView cell={r.cells[i] ?? []} href={r.href} onOpen={r.id && onOpen ? () => onOpen(r) : undefined} /></div></td>)}
            {actions ? <td className="act" data-l={s.t("actions", "Actions")} style={r.bg ? { background: r.bg } : undefined}><div>{r.id ? actions(r) : null}</div></td> : null}
          </tr>
          {more ? <tr><td colSpan={on.length + (actions ? 1 : 0)} style={{ background: "#eef3fd" }}>{more}</td></tr> : null}
        </Fragment>; })}</tbody> : null}
      </table>
      {rows.length ? null : <div className="none">{empty}</div>}
    </div>
  );
}
