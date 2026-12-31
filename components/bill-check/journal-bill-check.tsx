"use client";

/**
 * Journal Bill Checking (owner, 31 Dec 2026). One bill on one screen: quantity strip, three cards, goods, loadings, then directly below
 * the bill's CR and DR entry and every payment. A purchase bill shows no sales and a sales bill no purchase.
 *   <JournalBillCheck>   the page opened from ⋮ on the four transfer lists
 *   <BillCheckBody>      the same body on the Warehouse Register bill, which also shows what was sold from the bill
 * Display only: nothing here posts or changes a bill.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Eye, FileDown, Pencil, Printer, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { sayIn } from "@/lib/bill-check/say";
import { printStore } from "@/lib/store/print-store";
import type { BillCheck } from "@/lib/bill-check/model";
import { renderBillCheckPrintHtml } from "@/lib/bill-check/print-html";
import { cardsOf, dateText, DASH, headOf, kindName, nf, payText, sectionsOf, stripOf, transfersOf, type Row, type Say, type Section } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import type { BoardKind } from "@/lib/transfer-board/model";
import { PrintDocuments } from "./print-documents";
import { CellView, CheckTable, RowMenu, TableSettings, useCheckTable } from "./check-table";

const storageOf = (c: BillCheck, id: string) => `${c.sales ? "wr" : "bill"}:${c.row.kind}:${id}`;

/** Columns the user took out of a table on the screen stay out of the Bill report. */
export const hiddenOf = (c: BillCheck) => (id: string, col: { key: string; off?: boolean }) => {
  try { const on = JSON.parse(window.localStorage.getItem(`erp_jbc:${storageOf(c, id)}`) || "{}")?.on?.[col.key]; return typeof on === "boolean" ? !on : Boolean(col.off); } catch { return Boolean(col.off); }
};

/** Print or PDF of the bill, or of one entry of it, through the ERP's shared preview (templates, design, language, paper, WhatsApp). */
export function printBillCheck(c: BillCheck, lang: string, entry?: string, start?: "pdf") {
  const printedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const hidden = hiddenOf(c);
  const orientation = entry ? "portrait" as const : "landscape" as const;
  const draw = (l: string, o: "portrait" | "landscape") => renderBillCheckPrintHtml(c, sayIn(l), { orientation: o, printedAt, entry, hidden });
  printStore.openPrint(draw(lang, orientation), `${c.row.bookingNo}${entry ? `-${entry.replace(":", "-")}` : ""}`, {
    lang, start, templateKey: `journal:bill_check${entry ? "_entry" : ""}`, formKey: `journal|bill-check|${entry ? "entry" : c.row.kind}`,
    rebuild: ({ lang: l, orientation: o }) => draw(l, o),
  });
}

function SectionTable({ check, section, onView, onPrint }: { check: BillCheck; section: Section; onView: (r: Row) => void; onPrint: (id: string) => void }) {
  const s = useErpScreen("jbc");
  const prefs = useCheckTable(storageOf(check, section.id), section.columns);
  const icon = "h-3.5 w-3.5";
  return (
    <section data-testid={`jbc-${section.id}`} id={`jbc-${section.id}`}>
      {section.band ? <div className="band" style={{ background: section.head }}>{section.band.title}<span>{section.band.sub}</span></div> : null}
      <div className="mb-1.5 flex items-center gap-2.5"><h3 className="flex-1">{section.title}{section.count === undefined ? null : <em>{section.count}</em>}</h3>
        <TableSettings prefs={prefs} title={section.title} testId={`jbc-settings-${section.id}`} /></div>
      <CheckTable prefs={prefs} head={section.head} rows={section.rows} empty={section.empty} onOpen={onView}
        actions={section.actions ? (r) => r.id ? (
          <RowMenu label={r.cells[section.id === "goods" ? 1 : 0]?.[0]?.t || section.title} testId={`jbc-menu-${r.id}`} items={r.href
            ? [{ label: s.t("view", "View"), href: r.href, icon: <Eye className={icon} aria-hidden /> }]
            : [
              { label: s.t("view", "View"), onSelect: () => onView(r), icon: <Eye className={icon} aria-hidden /> },
              ...(r.edit ? [{ label: s.t("edit", "Edit"), href: r.edit, icon: <Pencil className={icon} aria-hidden /> }] : []),
              { label: s.t("print", "Print"), onSelect: () => onPrint(r.id!), icon: <Printer className={icon} aria-hidden /> },
              { label: s.t("pdf", "PDF"), onSelect: () => printBillCheck(check, s.lang, r.id, "pdf"), icon: <FileDown className={icon} aria-hidden /> },
            ]} />
        ) : null : undefined} />
    </section>
  );
}

/** One entry on its own: every column of its table, also the hidden ones. */
function EntryPanel({ check, section, row, say, onClose, onPrint }: { check: BillCheck; section: Section; row: Row; say: Say; onClose: () => void; onPrint: (id: string) => void }) {
  const s = useErpScreen("jbc");
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [onClose]);
  const name = `${section.title} ${Number(row.id!.split(":")[1]) + 1} · ${check.row.bookingNo}`, bill = cardsOf(check, say)[0];
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/50 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/25";
  return (
    <div role="dialog" aria-modal="true" aria-label={name} dir={s.dir} className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 print:hidden sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-[1000px] overflow-hidden rounded-xl bg-[#f4f6fa] shadow-2xl">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-white" style={{ background: section.head }}>
          <b className="me-auto text-sm">{name}</b>
          {row.edit ? <a href={row.edit} className={btn}><Pencil className="h-3.5 w-3.5" aria-hidden />{s.t("edit", "Edit")}</a> : null}
          <button type="button" className={btn} onClick={() => onPrint(row.id!)}><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
          <button type="button" autoFocus className={btn} aria-label={s.t("close", "Close")} onClick={onClose}><X className="h-4 w-4" aria-hidden /></button>
        </div>
        <div className="jbc grid gap-3 p-3 md:grid-cols-2">
          <div className="cd">{section.columns.map((c, i) => ({ c, cell: row.cells[i] })).filter(({ c }) => c.key !== "no").map(({ c, cell }) => <div className="r" key={c.key}><span>{c.label}</span><b><CellView cell={cell ?? []} /></b></div>)}</div>
          <div><CardView card={bill} /></div>
        </div>
      </div>
    </div>
  );
}

function CardView({ card }: { card: ReturnType<typeof cardsOf>[number] }) {
  return (
    <div className="cd">
      <h2 style={{ background: card.bg }}>{card.tag ? <i style={{ color: card.bg }}>{card.tag}</i> : null}{card.title}</h2>
      <div className="hd" style={{ background: card.soft }}><b><bdi>{card.name || DASH}</bdi></b><span><bdi>{card.code}</bdi></span></div>
      {card.rows.map(([k, v]) => <div className="r" key={k}><span>{k}</span><b><bdi>{v || DASH}</bdi></b></div>)}
    </div>
  );
}

/** The print window for the bill or one of its loadings; a payment or a goods line prints as its own slip. */
export function useBillPrint(check: BillCheck | null, lang: string) {
  const [at, setAt] = useState<{ load?: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  const print = useCallback((id?: string) => { if (!check) return; if (!id) setAt({}); else if (id.startsWith("loads:")) setAt({ load: Number(id.split(":")[1]) }); else printBillCheck(check, lang, id); }, [check, lang]);
  const hidden = useMemo(() => (check ? hiddenOf(check) : () => false), [check]);
  return { print, view: at && check ? <PrintDocuments check={check} load={at.load} onClose={close} reportHidden={hidden} /> : null };
}

export function BillCheckBody({ check }: { check: BillCheck }) {
  const s = useErpScreen("jbc"), say = useMemo(() => sayIn(s.lang), [s.lang]);
  const sections = useMemo(() => sectionsOf(check, say), [check, say]);
  const [view, setView] = useState<string | null>(null);
  const close = useCallback(() => setView(null), []);
  const at = view ? sections.find((x) => x.rows.some((r) => r.id === view)) : undefined, row = at?.rows.find((r) => r.id === view);
  const { print, view: papers } = useBillPrint(check, s.lang);
  const strip = stripOf(check, s.t), moved = transfersOf(check, say);
  return (
    <div dir={s.dir} className="jbc space-y-3" data-testid="jbc-body">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      <div className="jbc-box" style={{ ["--h" as any]: "#1b2660" }}>
        <table className="jbc-t st" data-testid="jbc-strip">
          <thead><tr>{strip.map((x) => [<th key={x.label} scope="col" className="num" style={{ width: "14%", background: x.bg }}>{x.label}</th>, <th key={`${x.label}g`} scope="col" className="num" style={{ width: "19.33%", background: x.bg }}>{s.t("gn", "G.W / N.W KG")}</th>])}</tr></thead>
          <tbody><tr>{strip.map((x) => [
            <td key={x.label} className="num" style={{ background: x.soft, color: x.ink }}>{x.list.length ? x.list.map((q) => <span className="l" key={q.unit}><span className="big">{nf(q.qty)}</span> {q.unit ? say.value(q.unit) : ""}</span>) : DASH}</td>,
            <td key={`${x.label}g`} className="num" style={{ background: x.soft, color: x.ink }}>{x.list.length ? x.list.map((q) => <span className="l big" dir="ltr" key={q.unit}>{nf(q.gross)} / {nf(q.net)}</span>) : DASH}</td>,
          ])}</tr></tbody>
        </table>
      </div>
      <div className="jbc-cards" data-testid="jbc-cards">{cardsOf(check, say).map((c) => <CardView key={c.title} card={c} />)}</div>
      {sections.map((x) => <SectionTable key={x.id} check={check} section={x} onView={(r) => setView(r.id ?? null)} onPrint={print} />)}
      <section data-testid="jbc-transferred"><h3 className="mb-1.5">{s.t("transferred_to", "Transferred to")}</h3>
        <div className="jbc-box" style={{ ["--h" as any]: headOf(check) }}><table className="jbc-t"><thead><tr>{moved.map((m) => <th key={m.name} scope="col">{m.name}</th>)}</tr></thead>
          <tbody><tr>{moved.map((m) => <td key={m.name} data-l={m.name} style={{ background: m.done ? "#dcf5e6" : "#fdeeb0" }}><div><span className="l"><b style={{ color: m.done ? "#0d5132" : "#8a4207" }}>{m.status}</b></span><span className="l"><bdi>{m.no}</bdi></span><span className="l">{m.date}</span></div></td>)}</tr></tbody></table></div>
      </section>
      {at && row ? <EntryPanel check={check} section={at} row={row} say={say} onClose={close} onPrint={print} /> : null}
      {papers}
    </div>
  );
}

export function JournalBillCheck({ kind, id, onBack }: { kind: BoardKind; id: string; onBack: () => void }) {
  const s = useErpScreen("jbc");
  const [check, setCheck] = useState<BillCheck | null>(null);
  const [error, setError] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let gone = false;
    setCheck(null); setError(false);
    fetch(`/api/erp/transfer-board/check?kind=${kind}&id=${encodeURIComponent(id)}&lang=${s.lang}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => { const body = await r.json(); if (!r.ok || !body?.ok) throw new Error("load"); if (!gone) setCheck(body.data.check); })
      .catch(() => { if (!gone) setError(true); });
    return () => { gone = true; };
  }, [kind, id, again, s.lang]);
  useEffect(() => { window.scrollTo?.(0, 0); }, [id]);
  const { print, view: papers } = useBillPrint(check, s.lang);
  const title = s.t("title", "Journal Bill Checking");
  return (
    <section dir={s.dir} className="space-y-3" data-testid="journal-bill-check">
      <DemoTopBar testId="jbc-top" icon={<ClipboardCheck />} title={title} onBack={onBack} backLabel={s.t("back", "Back")}
        chips={check ? [`${kindName(check, s.t)} · ${check.row.bookingNo} · ${dateText(check.row.date, s.lang)}`, check.row.branchName || DASH, payText(check, s.t)] : undefined}>
        {check ? <button type="button" className={demoWhiteBtn} onClick={() => print()} data-testid="jbc-print"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button> : null}
        {check ? <a className={demoGhostBtn} href={check.row.editHref}><Pencil className="h-3.5 w-3.5" aria-hidden />{s.t("edit", "Edit")}</a> : null}
        <button type="button" className={demoGhostBtn} onClick={onBack} aria-label={s.t("close", "Close")} data-testid="jbc-close"><X className="h-4 w-4" aria-hidden /></button>
      </DemoTopBar>
      {error ? <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm font-semibold text-rose-900">{s.t("load_error", "Could not load this bill.")} <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>{s.t("try_again", "Try again")}</button></div>
        : check ? <BillCheckBody check={check} /> : <p role="status" className="p-6 text-center text-sm text-slate-600">{s.t("loading_bill", "Loading the bill…")}</p>}
      {papers}
    </section>
  );
}
