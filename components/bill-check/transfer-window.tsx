"use client";

/**
 * Transfer page and View of Purchase Booking, Local Purchase, Sales Booking and Local Sales (owner, 31 Dec 2026, new look 1 Jan 2027): the
 * same page before and after the transfer. The bill in the middle, one panel at the side (the checks, the total, the transfer button, the
 * two receipts, serials and history, what to show). A transferred bill is locked. Print and ⋮ open every paper of the bill.
 * Display only: the button that writes is the screen's own (`action`) and is not changed here. When the bill cannot be read the earlier
 * record window is shown, so a transfer is never blocked by this page.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Lock, MoreVertical, Printer, X } from "lucide-react";
import { RecordSectionView, RecordWindow } from "@/components/design/record-view";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { freshConfig, shows, type DocConfig, type DocId } from "@/lib/bill-check/documents";
import type { BillCheck } from "@/lib/bill-check/model";
import { sayIn } from "@/lib/bill-check/say";
import { dateText, headOf } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { isPosted, SCREEN_CSS, transferScreen, transferSwitches, transferTitle, viewTitle } from "@/lib/bill-check/transfer";
import { printRecord } from "@/lib/reports/record-print";
import type { BoardKind } from "@/lib/transfer-board/model";
import { hiddenOf } from "./journal-bill-check";
import { BillPrintView } from "./bill-print-view";
import { PrintDocuments } from "./print-documents";

type Props = React.ComponentProps<typeof RecordWindow> & { bill: { kind: BoardKind; id: string; /** read the bill again when this changes, e.g. after the transfer */ stamp?: unknown }; /** opened as the bill's View */ viewing?: boolean; /** opens the bill's own form; who may edit is decided there */ onEdit?: () => void };

/** How long the transfer page waits for the bill before it opens the earlier window instead. */
export const TRANSFER_WAIT_MS = 8000;
const SAVED = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** Parts of the earlier record that this page shows in its own way. */
const COVERED = new Set(["cards", "goods", "three", "final", "loadings", "payments", "post"]);

const CSS = `
.trw{font-size:12.5px;line-height:18px}.trw .pn{padding:0 16px 15px;border:1px solid #c9d2e0;border-radius:16px;background:#fff;color:#0f1b33;box-shadow:0 14px 34px -18px rgba(20,35,80,.35);overflow:hidden}.trw .pn :is(h2,h3,p){margin:0}.trw .pn h2{margin:0 -16px 13px;padding:12px 16px;background:linear-gradient(120deg,color-mix(in srgb,var(--h),#000 22%),var(--h));color:#fff;font-size:16px;line-height:22px;font-weight:700}.trw .pn h3,.trw .pn summary{margin:15px 0 3px;font-size:13.5px;line-height:20px;font-weight:700}.trw .pn summary{min-height:26px;cursor:pointer}
.trw .pn .say{margin:0 0 9px;padding:8px 10px;border-radius:8px;background:#fdeeb0;color:#6b4300;font-weight:500;overflow-wrap:anywhere}.trw .pn .say.ok{background:#dcf5e6;color:#0d5132}.trw .pn .say b{font-weight:600}
.trw .pn ul{list-style:none;margin:0 0 9px;padding:0}.trw .pn li{position:relative;display:flex;align-items:center;gap:9px;min-height:33px;font-size:13px}.trw .pn li i{position:relative;z-index:1;flex:none;display:grid;place-items:center;width:18px;height:18px;border:2px solid #8b9ab0;border-radius:50%;background:#fff;color:#45536b;font-style:normal;font-size:10.5px}.trw .pn li.ok i{border-color:#15803d;background:#15803d;color:#fff}.trw .pn li:not(:last-child)::after{content:"";position:absolute;inset-inline-start:8px;top:50%;width:2px;height:100%;background:#bfe0cb}.trw .pn li:not(.ok){color:#45536b}
.trw .pn .tot{padding:10px 13px 9px;border-radius:12px;background:color-mix(in srgb,var(--h),#fff 92%)}.trw .pn .tot b{display:block;color:var(--h);font-size:21px;line-height:29px;font-weight:700;overflow-wrap:anywhere}.trw .pn .tot span{display:block;color:#33425c}
.trw .pn .act{display:grid;gap:8px;margin-top:10px}.trw .pn .lkd{display:flex;align-items:center;justify-content:center;gap:8px;min-height:40px;border-radius:10px;background:#e3f4ea;color:#0f5e2f;font-size:14px;font-weight:700}.trw .pn .lkd~span.fk.dn{display:none!important}
.trw .fk{display:flex!important;align-items:center;justify-content:center;width:100%;min-height:42px;padding:5px 12px;border:1px solid #9aa8bc;border-radius:11px;background:#fff;color:#0f1b33;font:inherit;font-size:14px;font-weight:600;text-align:center;cursor:pointer}.trw .fk:hover{background:#eef2f9}.trw .fk.go,.trw .fk.dn{background:#12803f;border-color:#0f7238;color:#fff}.trw .fk.go{min-height:48px;font-size:16px}.trw .fk.go:hover{background:#0d6a33}.trw .fk.pr{background:#1b2f7a;border-color:#1b2f7a;color:#fff}.trw .fk.pr:hover{background:#2a43a5}.trw .fk:disabled{cursor:not-allowed;background:#e3e8f0;border-color:#b4c0d1;color:#55637a}
.trw .rcs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:9px}.trw .rcs button{display:flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:3px 6px;border:1px solid #9aa8bc;border-radius:11px;background:#fff;font-size:13px;font-weight:600}.trw .rcs button:hover{background:#eef2f9}.trw .rcs i{padding:0 7px;border-radius:5px;color:#fff;font-style:normal;font-weight:700;font-size:12px}
.trw .pn .kv3{display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-bottom:1px solid #e9eef5}.trw .pn .kv3 span{color:#536079;overflow-wrap:anywhere}.trw .pn .kv3 b{font-weight:600;text-align:end;overflow-wrap:anywhere}
.trw .pn label{display:flex;align-items:center;gap:9px;min-height:30px;font-weight:500;cursor:pointer}.trw .pn input{width:16px;height:16px;accent-color:#1d4ed8}
.trw .rv{position:static}.trw .rv :is(.sc,.nte){border-radius:10px}.trw .rv .sc{padding:9px 13px;border:1px solid #c3cedd}.trw .rv .lnk{font-size:12.5px}
@media(min-width:640px) and (max-width:1279px){.trw .pn{columns:2;column-gap:30px}.trw .pn h2{column-span:all}.trw .pn>*{break-inside:avoid}}`;

export function TransferWindow({ bill, viewing, onEdit, ...old }: Props) {
  const { view, side, onClose, action, notice, children, busy, testId, extras, scope, formKey, onPrint } = old;
  const s = useErpScreen("jbc"), { kind, id, stamp } = bill;
  const [check, setCheck] = useState<BillCheck | null | undefined>(() => (SAVED.test(id) ? undefined : null));
  useEffect(() => { setCheck(SAVED.test(id) ? undefined : null); }, [kind, id, s.lang]);
  useEffect(() => {
    if (!SAVED.test(id)) return;
    let live = true;
    // Owner 1-Jan-2027: the transfer must never look stuck. When the bill has not come back in time the earlier window (with the
    // screen's own Transfer button) opens instead, and a late answer is ignored so the page does not jump under the user.
    const late = window.setTimeout(() => { if (!live) return; live = false; setCheck((c) => (c === undefined ? null : c)); }, TRANSFER_WAIT_MS);
    fetch(`/api/erp/transfer-board/check?kind=${kind}&id=${encodeURIComponent(id)}&lang=${s.lang}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => { const body = await r.json(); if (live) setCheck(r.ok && body?.ok && body.data?.check?.row ? body.data.check : null); })
      .catch(() => { if (live) setCheck((c) => c ?? null); })
      .finally(() => { live = false; window.clearTimeout(late); });
    return () => { live = false; window.clearTimeout(late); };
  }, [kind, id, s.lang, stamp]);

  // What the user wrote on the bill comes from the record itself.
  const full = useMemo<BillCheck | null>(() => {
    if (!check) return null;
    const notes = view.sections.flatMap((x): [string, string][] => ("reports" in x ? x.reports.flatMap((r): [string, string][] => (r.note?.trim() ? [[r.noteTitle || r.title, r.note.trim()]] : [])) : "text" in x && x.text.trim() ? [[x.title, x.text.trim()]] : []));
    return { ...check, notes };
  }, [check, view.sections]);
  const say = useMemo(() => sayIn(s.lang), [s.lang]);
  const more = view.sections.filter((x) => !COVERED.has(x.key));

  const cfgKey = `erp_jbc_doc:${kind}:transfer`;
  const [cfg, setCfg] = useState<DocConfig>(() => freshConfig("transfer"));
  const read = useCallback(() => { try { const v = JSON.parse(window.localStorage.getItem(cfgKey) || "null"); setCfg({ ...freshConfig("transfer"), ...(v && typeof v === "object" ? v : {}) }); } catch { /* private window */ } }, [cfgKey]);
  useEffect(read, [read]);
  const flip = (key: string, off?: boolean) => { const next = { ...cfg, on: { ...cfg.on, [key]: !shows(cfg, key, off) } }; setCfg(next); try { window.localStorage.setItem(cfgKey, JSON.stringify(next)); } catch { /* private window */ } };
  const [paper, setPaper] = useState<DocId | null>(null);
  const closePaper = useCallback(() => { setPaper(null); read(); }, [read]);
  // ⋮ and the Print view: one place for every paper
  const [menu, setMenu] = useState(false), [printing, setPrinting] = useState(false);
  const openPaper = (x: DocId) => { setMenu(false); setPrinting(false); setPaper(x); };

  const root = useRef<HTMLDivElement>(null), closing = useRef(onClose), held = useRef(false);
  closing.current = onClose; held.current = Boolean(busy) || paper !== null || printing;
  const mine = check !== null;
  useEffect(() => {
    if (!mine) return;
    const before = document.body.style.overflow, from = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden"; root.current?.querySelector<HTMLElement>("button")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !held.current && root.current?.contains(document.activeElement)) closing.current(); };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", key); from?.focus?.(); };
  }, [mine]);
  const on = useCallback((x: { key: string; off?: boolean }) => shows(cfg, x.key, x.off), [cfg]);
  const html = useMemo(() => (full ? transferScreen(full, say, on) : ""), [full, say, on]);

  if (check === null) return <RecordWindow {...old} />;
  if (typeof document === "undefined") return null;
  const head = full ? headOf(full) : "#1b2660", posted = full ? isPosted(full) : Boolean(view.ok), title = full ? (viewing ? viewTitle(full, say) : transferTitle(full, say)) : view.title, TAG = { DR: "#1d4ed8", CR: "#14743a" } as const;
  const btn = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/50 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-60";
  return createPortal(
    <div ref={root} role="dialog" data-full-page aria-modal="true" aria-label={`${title} ${view.no}`} dir={s.dir} data-testid={testId ?? "record-window"} className="trw fixed inset-0 z-[70] overflow-y-auto bg-[#e9edf4] p-3 text-slate-900 print:hidden">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS + SCREEN_CSS + CSS }} />
      <div className="mx-auto mb-3 flex max-w-[1500px] flex-wrap items-center gap-2 rounded-[10px] px-2.5 py-[7px] text-white" style={{ background: head }}>
        <button type="button" disabled={busy} onClick={onClose} className={`${btn} !border-white !bg-white !text-[#1b2660]`} data-testid="transfer-back"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{s.t("back", "Back")}</button>
        <h1 className="m-0 text-sm font-bold">{title} · <bdi dir="ltr">{view.no}</bdi></h1>
        <span className={`me-auto rounded-md px-2.5 py-0.5 text-[12.5px] font-semibold ${posted ? "bg-[#dcf5e6] text-[#0d5132]" : "bg-[#fdeeb0] text-[#6b4300]"}`}>{posted ? s.t("transferred", "Transferred") : s.t("not_transferred", "Not transferred")}</span>
        {full ? <><button type="button" className={`${btn} !border-white !bg-white !text-[#1b2660]`} onClick={() => setPrinting(true)} data-testid="transfer-print"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
          <div className="relative"><button type="button" aria-label={s.t("actions", "Actions")} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) setMenu(false); }} className={`${btn} w-8 justify-center !px-0`} data-testid="transfer-menu"><MoreVertical className="h-4 w-4" aria-hidden /></button>
            {menu ? <div role="menu" className="absolute end-0 top-9 z-10 w-52 overflow-hidden rounded-lg border border-slate-400 bg-white text-slate-900 shadow-xl">{([["print_view", s.t("print_view", "Print view"), () => { setMenu(false); setPrinting(true); }], ["transfer", s.t("d_transfer", "Transfer paper"), () => openPaper("transfer")], ["receipt_dr", s.t("d_receipt_dr", "DR Receipt"), () => openPaper("receipt_dr")], ["receipt_cr", s.t("d_receipt_cr", "CR Receipt"), () => openPaper("receipt_cr")]] as const).map(([k, label, run]) =>
              <button key={k} type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} onClick={run} data-testid={`transfer-menu-${k}`} className="block min-h-[38px] w-full border-b border-slate-200 px-4 text-start text-[13px] font-semibold last:border-0 hover:bg-indigo-50">{label}</button>)}</div> : null}</div></> : null}
        <button type="button" disabled={busy} onClick={onClose} aria-label={s.t("close", "Close")} className={`${btn} w-8 justify-center !px-0`}><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="mx-auto grid max-w-[1500px] grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_290px]">
        <article className="min-w-0 rounded-2xl border border-[#c9d2e0] bg-white px-3 py-3 shadow-[0_14px_34px_-18px_rgba(20,35,80,.35)] sm:px-5 sm:py-4">
          <div className="grid gap-3">
            {notice ? <div className="rv grid gap-2">{notice}</div> : null}
            {full ? <div className="jbc" data-testid="transfer-sheet" onClick={(e) => { const at = (e.target as HTMLElement).closest<HTMLElement>("[data-rc]"); if (at) setPaper(at.dataset.rc === "DR" ? "receipt_dr" : "receipt_cr"); }} dangerouslySetInnerHTML={{ __html: html }} />
              : <p role="status" data-testid="transfer-loading" className="flex items-center justify-center gap-3 p-8 text-center text-[15px] font-semibold text-slate-800"><span aria-hidden className="h-5 w-5 animate-spin rounded-full border-[3px] border-slate-300 border-t-blue-600" />{s.t("loading_wait", "Loading the bill, please wait…")}</p>}
            <div className="rv grid gap-2 empty:hidden">{full ? more.filter((x) => on({ key: `x_${x.key}`, off: true })).map((x) => <RecordSectionView key={x.key} s={x} extra={extras?.[x.key]} />) : null}{children}</div>
          </div>
        </article>
        <aside className="pn" style={{ "--h": head } as React.CSSProperties} data-testid="transfer-side">
          {side && full ? <>
            <h2>{side.title}</h2><p className={`say ${posted ? "ok" : ""}`}>{side.say}{posted ? <> <b>{s.t("no_second", "This bill cannot be transferred again.")}</b></> : null}</p>
            {side.steps?.length ? <ul data-testid="record-steps">{side.steps.map(([l, ok], i) => <li key={l} className={ok ? "ok" : ""}><i>{ok ? "✓" : i + 1}</i><span>{l}</span></li>)}</ul> : null}
            {side.total ? <div className="tot"><span>{side.total.label}</span><b><bdi dir="ltr">{side.total.value}</bdi></b>{side.total.under ? <span><bdi dir="ltr">{side.total.under}</bdi></span> : null}</div> : null}
          </> : null}
          {action && full ? <div className="act">{posted ? <p className="lkd" data-testid="transfer-locked"><Lock className="h-4 w-4" aria-hidden />{s.t("already_transferred", "Already transferred")}</p> : null}{action}{onEdit ? <button type="button" className="fk" disabled={busy} onClick={onEdit} data-testid="transfer-edit">{s.t("edit", "Edit")}</button> : null}</div> : null}
          {side?.entries?.length && full ? <div className="rcs">{side.entries.map((e) => <button key={e.tag} type="button" onClick={() => setPaper(e.tag === "DR" ? "receipt_dr" : "receipt_cr")} data-testid={`transfer-receipt-${e.tag.toLowerCase()}`}><i style={{ background: TAG[e.tag] }}>{e.tag}</i>{e.tag === "DR" ? s.t("d_receipt_dr", "DR Receipt") : s.t("d_receipt_cr", "CR Receipt")}</button>)}</div> : null}
          {full && side?.rows.length ? <><h3>{s.t("transfer_details", "Transfer details")}</h3>{side.rows.map(([k, v], i) => <div key={`${k}${i}`} className="kv3"><span>{k}</span><b><bdi>{v == null || v === "" ? "—" : v}</bdi></b></div>)}</> : null}
          {full && side?.log?.length ? <><h3>{s.t("history", "History")}</h3>{side.log.map(([k, v], i) => <div key={i} className="kv3"><span>{k}</span><b><bdi>{v}</bdi></b></div>)}</> : null}
          {full ? <details><summary>{s.t("what_to_show", "What to show")}</summary>
            {transferSwitches(full, say).map((x) => <label key={x.key}><input type="checkbox" checked={on(x)} onChange={() => flip(x.key, x.off)} />{x.label}</label>)}
            {more.map((x) => <label key={x.key}><input type="checkbox" checked={on({ key: `x_${x.key}`, off: true })} onChange={() => flip(`x_${x.key}`, true)} />{x.title}</label>)}</details> : null}
        </aside>
      </div>
      {full && printing ? <BillPrintView kind={kind} id={id} title={`${title} · ${view.no}`} busyText={s.t("loading_bill", "Loading the bill…")} onClose={() => setPrinting(false)} onMissing={() => openPaper("transfer")}
        actions={<button type="button" onClick={() => openPaper("transfer")} data-testid="print-view-papers" className="inline-flex h-10 items-center rounded-lg border border-slate-600 bg-slate-800 px-3 text-[13px] font-bold text-slate-100 hover:bg-slate-700">{s.t("transfer_papers", "Transfer paper and receipts")}</button>} /> : null}
      {full && paper ? <PrintDocuments check={full} start={paper} transfer onClose={closePaper}
        more={<button type="button" className="flex min-h-[36px] w-full items-center gap-2 rounded-md px-2 text-start text-[12.5px] font-semibold text-slate-900 hover:bg-indigo-50" data-testid="transfer-old-print" onClick={onPrint ?? (() => void printRecord({ view, sections: view.sections, lang: s.lang, formKey, scope }))}><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("old_print", "Earlier print of this page")}</button>} reportHidden={hiddenOf(full)} /> : null}
    </div>, document.body);
}
