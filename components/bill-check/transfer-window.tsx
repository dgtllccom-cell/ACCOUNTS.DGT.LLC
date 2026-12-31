"use client";

/**
 * Transfer page of Purchase Booking, Local Purchase, Sales Booking and Local Sales (owner, 31 Dec 2026): the same page before and after
 * the transfer, one panel at the side (the checks, the DR and CR written, the total, the transfer button, its serials and history, what
 * to show) and the bill in the middle. DR and CR open their receipt; Print opens every paper of the bill.
 * Display only: the button that writes is the screen's own (`action`) and is not changed here. When the bill cannot be read the earlier
 * record window is shown, so a transfer is never blocked by this page.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Printer, X } from "lucide-react";
import { RecordSectionView, RecordWindow } from "@/components/design/record-view";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { freshConfig, shows, type DocConfig, type DocId } from "@/lib/bill-check/documents";
import type { BillCheck } from "@/lib/bill-check/model";
import { sayIn } from "@/lib/bill-check/say";
import { dateText, headOf } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { isPosted, TRANSFER_CSS, transferSheet, transferSwitches, transferTitle } from "@/lib/bill-check/transfer";
import { printRecord } from "@/lib/reports/record-print";
import type { BoardKind } from "@/lib/transfer-board/model";
import { hiddenOf } from "./journal-bill-check";
import { PrintDocuments } from "./print-documents";

type Props = React.ComponentProps<typeof RecordWindow> & { bill: { kind: BoardKind; id: string; /** read the bill again when this changes, e.g. after the transfer */ stamp?: unknown } };

const SAVED = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** Parts of the earlier record that this page shows in its own way. */
const COVERED = new Set(["cards", "goods", "three", "final", "loadings", "payments", "post"]);

const CSS = `
.trw{font-size:12.5px;line-height:18px}.trw .pn{color:#fff}.trw .pn :is(h2,h3,p){margin:0}.trw .pn h2{font-size:15px;line-height:21px;font-weight:700}.trw .pn h3{margin-top:14px;font-size:12.5px;font-weight:700}
.trw .pn .say{margin:6px 0 9px;padding:7px 10px;border-radius:7px;background:#fdeeb0;color:#6b4300;font-weight:500}.trw .pn .say.ok{background:#dcf5e6;color:#0d5132}
.trw .pn ul{list-style:none;margin:0 0 9px;padding:0}.trw .pn li{display:flex;align-items:center;gap:8px;min-height:28px;border-bottom:1px solid #33418a}.trw .pn li i{flex:none;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#44529c;color:#fff;font-style:normal;font-size:11px}.trw .pn li.ok i{background:#15803d}.trw .pn li:not(.ok){color:#cfd9ff}
.trw .pn .acc{display:flex;gap:9px;align-items:flex-start;width:100%;margin-bottom:7px;padding:8px 10px;border:0;border-radius:8px;background:#fff;color:#0f1b33;font:inherit;text-align:start;cursor:pointer}.trw .pn .acc:hover{background:#e8edfb}.trw .pn .acc>i{flex:none;padding:1px 8px;border-radius:6px;color:#fff;font-style:normal;font-weight:700}.trw .pn .acc span{min-width:0}.trw .pn .acc :is(b,small,strong,u){display:block;overflow-wrap:anywhere}.trw .pn .acc small{color:#45536b;font-size:12px}.trw .pn .acc strong{font-size:14px;line-height:20px}.trw .pn .acc u{color:#1d4ed8;font-weight:600}
.trw .pn .tot{padding:9px 10px;border-radius:8px;background:#dcf5e6;color:#0d5132;text-align:center}.trw .pn .tot b{display:block;font-size:19px;line-height:26px;overflow-wrap:anywhere}.trw .pn .tot span{display:block}
.trw .pn .act{display:grid;gap:8px;margin-top:9px}.trw .fk{display:flex!important;align-items:center;justify-content:center;width:100%;min-height:40px;padding:5px 12px;border:1px solid #8fa3e8;border-radius:8px;background:#2b3a80;color:#fff;font:inherit;font-size:13px;font-weight:600;text-align:center;cursor:pointer}.trw .fk:hover{background:#3a4a9a}.trw .fk.go,.trw .fk.dn{background:#15803d;border-color:#15803d}.trw .fk.go:hover{background:#116932}.trw .fk.pr{background:#1d4ed8;border-color:#7f9cf0}.trw .fk:disabled{cursor:not-allowed;background:#56618f;border-color:#7681ad;color:#e3e8fb}
.trw .pn .kv3{display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-bottom:1px solid #33418a}.trw .pn .kv3 span{color:#cfd9ff}.trw .pn .kv3 b{font-weight:600;text-align:end;overflow-wrap:anywhere}
.trw .pn label{display:flex;align-items:center;gap:9px;min-height:30px;font-weight:500;cursor:pointer}.trw .pn input{width:16px;height:16px;accent-color:#3b6cf6}
.trw .rv{position:static}.trw .rv :is(.sc,.nte){border-radius:8px}.trw .rv .sc{padding:9px 13px;border:1px solid #c3cedd}.trw .rv .lnk{font-size:12.5px}`;

export function TransferWindow({ bill, ...old }: Props) {
  const { view, side, onClose, action, notice, children, busy, testId, extras, scope, formKey, onPrint } = old;
  const s = useErpScreen("jbc"), { kind, id, stamp } = bill;
  const [check, setCheck] = useState<BillCheck | null | undefined>(() => (SAVED.test(id) ? undefined : null));
  useEffect(() => { setCheck(SAVED.test(id) ? undefined : null); }, [kind, id, s.lang]);
  useEffect(() => {
    if (!SAVED.test(id)) return;
    let live = true;
    fetch(`/api/erp/transfer-board/check?kind=${kind}&id=${encodeURIComponent(id)}&lang=${s.lang}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => { const body = await r.json(); if (live) setCheck(r.ok && body?.ok && body.data?.check?.row ? body.data.check : null); })
      .catch(() => { if (live) setCheck((c) => c ?? null); });
    return () => { live = false; };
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

  const root = useRef<HTMLDivElement>(null), closing = useRef(onClose), held = useRef(false);
  closing.current = onClose; held.current = Boolean(busy) || paper !== null;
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
  const html = useMemo(() => (full ? transferSheet(full, say, on, true) : ""), [full, say, on]);

  if (check === null) return <RecordWindow {...old} />;
  if (typeof document === "undefined") return null;
  const head = full ? headOf(full) : "#1b2660", posted = full ? isPosted(full) : Boolean(view.ok), title = full ? transferTitle(full, say) : view.title, TAG = { DR: "#1d4ed8", CR: "#14743a" } as const;
  const btn = "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/50 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-60";
  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={`${title} ${view.no}`} dir={s.dir} data-testid={testId ?? "record-window"} className="trw fixed inset-0 z-[70] overflow-y-auto bg-[#e9edf4] p-3 text-slate-900 print:hidden">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS + TRANSFER_CSS + CSS }} />
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[10px] px-2.5 py-[7px] text-white" style={{ background: head }}>
        <button type="button" disabled={busy} onClick={onClose} className={`${btn} !border-white !bg-white !text-[#1b2660]`} data-testid="transfer-back"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{s.t("back", "Back")}</button>
        <h1 className="m-0 me-auto text-sm font-bold">{title} · <bdi dir="ltr">{view.no}</bdi></h1>
        {full ? <button type="button" className={`${btn} !border-white !bg-white !text-[#1b2660]`} onClick={() => setPaper("transfer")} data-testid="transfer-print"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button> : null}
        <button type="button" disabled={busy} onClick={onClose} aria-label={s.t("close", "Close")} className={`${btn} w-8 justify-center !px-0`}><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside className="pn rounded-[10px] bg-[#1b2660] p-3 lg:sticky lg:top-0 lg:max-h-[calc(100vh-24px)] lg:overflow-y-auto" data-testid="transfer-side">
          {side && full ? <>
            <h2>{side.title}</h2><p className={`say ${posted ? "ok" : ""}`}>{side.say}</p>
            {side.steps?.length ? <ul data-testid="record-steps">{side.steps.map(([l, ok], i) => <li key={l} className={ok ? "ok" : ""}><i>{ok ? "✓" : i + 1}</i><span>{l}</span></li>)}</ul> : null}
            {side.entries?.map((e) => <button key={e.tag} type="button" className="acc" disabled={!full} onClick={() => setPaper(e.tag === "DR" ? "receipt_dr" : "receipt_cr")} data-testid={`transfer-receipt-${e.tag.toLowerCase()}`}>
              <i style={{ background: TAG[e.tag] }}>{e.tag}</i><span><b><bdi>{e.name}</bdi></b>{e.code ? <small><bdi dir="ltr">{e.code}</bdi></small> : null}<strong><bdi dir="ltr">{e.amount}</bdi></strong><u>{e.tag === "DR" ? s.t("d_receipt_dr", "DR Receipt") : s.t("d_receipt_cr", "CR Receipt")}</u></span></button>)}
            {side.total ? <div className="tot"><span>{side.total.label}</span><b><bdi dir="ltr">{side.total.value}</bdi></b>{side.total.under ? <span><bdi dir="ltr">{side.total.under}</bdi></span> : null}</div> : null}
          </> : null}
          {action && full ? <div className="act">{action}</div> : null}
          {full ? <div className="act"><button type="button" className="fk" onClick={() => setPaper("transfer")}>{s.t("print_pdf", "Print / PDF")}</button></div> : null}
          {full && side?.rows.length ? <><h3>{s.t("transfer_details", "Transfer details")}</h3>{side.rows.map(([k, v], i) => <div key={`${k}${i}`} className="kv3"><span>{k}</span><b><bdi>{v == null || v === "" ? "—" : v}</bdi></b></div>)}</> : null}
          {full && side?.log?.length ? <><h3>{s.t("history", "History")}</h3>{side.log.map(([k, v], i) => <div key={i} className="kv3"><span>{k}</span><b><bdi>{v}</bdi></b></div>)}</> : null}
          {full ? <><h3>{s.t("what_to_show", "What to show")}</h3>
            {transferSwitches(full, say).map((x) => <label key={x.key}><input type="checkbox" checked={on(x)} onChange={() => flip(x.key, x.off)} />{x.label}</label>)}
            {more.map((x) => <label key={x.key}><input type="checkbox" checked={on({ key: `x_${x.key}`, off: true })} onChange={() => flip(`x_${x.key}`, true)} />{x.title}</label>)}</> : null}
        </aside>
        <article className="min-w-0 overflow-hidden rounded-[10px] bg-white shadow-[0_3px_14px_rgba(15,27,51,.16)]">
          <header className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-white" style={{ background: head }}>
            <div className="min-w-0 flex-1"><b className="block text-[17px] leading-6">{title}</b><span className="text-slate-100"><bdi dir="ltr">{view.no}</bdi>{full ? <> · {dateText(full.row.date, s.lang)} · <bdi>{full.row.branchName}</bdi></> : null}</span></div>
            <span className={`rounded-md px-2.5 py-0.5 text-[13px] font-semibold ${posted ? "bg-[#dcf5e6] text-[#0d5132]" : "bg-[#fdeeb0] text-[#6b4300]"}`}>{posted ? s.t("transferred", "Transferred") : s.t("not_transferred", "Not transferred")}</span>
          </header>
          <div className="grid gap-3 px-4 pb-4 pt-3.5">
            {notice ? <div className="rv grid gap-2">{notice}</div> : null}
            {full ? <div className="jbc" data-testid="transfer-sheet" onClick={(e) => { const at = (e.target as HTMLElement).closest<HTMLElement>("[data-rc]"); if (at) setPaper(at.dataset.rc === "DR" ? "receipt_dr" : "receipt_cr"); }} dangerouslySetInnerHTML={{ __html: html }} />
              : <p role="status" className="p-8 text-center text-sm text-slate-700">{s.t("loading_bill", "Loading the bill…")}</p>}
            <div className="rv grid gap-2 empty:hidden">{full ? more.filter((x) => on({ key: `x_${x.key}`, off: true })).map((x) => <RecordSectionView key={x.key} s={x} extra={extras?.[x.key]} />) : null}{children}</div>
          </div>
        </article>
      </div>
      {full && paper ? <PrintDocuments check={full} start={paper} transfer onClose={closePaper}
        more={<button type="button" className="flex min-h-[36px] w-full items-center gap-2 rounded-md px-2 text-start text-[12.5px] font-semibold text-slate-900 hover:bg-indigo-50" data-testid="transfer-old-print" onClick={onPrint ?? (() => void printRecord({ view, sections: view.sections, lang: s.lang, formKey, scope }))}><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("old_print", "Earlier print of this page")}</button>} reportHidden={hiddenOf(full)} /> : null}
    </div>, document.body);
}
