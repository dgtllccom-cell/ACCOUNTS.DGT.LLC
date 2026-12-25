"use client";

/**
 * Transfer screen of a purchase booking (owner design, 16-Dec-2026): the bill as one A4 page, and beside it the one button, the payment
 * details in both currencies, the transfer history and where the bill is now.
 *
 * The button is the only thing here that writes. It shows the exact DR/CR posting first (the server's read-only preview) and posts it
 * once, through the same API as before, when the user presses it: RED while it can be posted, GREEN when it is already posted.
 * It is a separate step from Booking Save and from Loading Transfer.
 */
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeftRight, Check, Clock, FileText, Loader2, Pencil, Printer, X } from "lucide-react";
import { CurrencyName } from "@/components/i18n/currency-name";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeUom } from "@/lib/i18n/uom";
import { toBaseAmount } from "@/lib/purchases/fx-operator";
import { bookingMoney, bookingStages, type BookingTransferHistory, type StageKey, type StageState } from "@/lib/purchases/booking-position";
import type { LedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";
import { resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";
import { billPlace, day, money, placeSentence, PURCHASE_BILL_FORM_KEY, renderPurchaseBill } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { useFormDesign } from "@/features/office-studio/use-form-design";
import { printStore } from "@/lib/store/print-store";
import { A4_PAGE_WIDTH_PX } from "@/components/ui/a4-document-viewer";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";

type Preview = LedgerTransferPreview & { history?: BookingTransferHistory | null };

const dayTime = (v: string | null) => (v ? `${day(v)}, ${new Date(v).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "—");

/** The server's reasons arrive as English sentences; the known ones are shown in the reader's language, anything else as it came. */
const BLOCKER_KEYS: Array<[string, string]> = [
  ["already posted", "b_posted"], ["ledger is not linked", "b_no_ledger"], ["ledgers are the same", "b_same"], ["exchange rate is missing", "b_rate"], ["does not match the saved bill total", "b_total"],
];

export function BookingLedgerTransferDialog(props: {
  orderId: string;
  /** the register row of the bill (its saved form, goods and paid figures) */
  order: Record<string, any> | null;
  finalCurrency: string;
  open: boolean;
  onClose: () => void;
  onPosted: () => void;
  onOpenPayment: (order: Record<string, any>) => void;
  lang: string;
}) {
  const { orderId, order, finalCurrency, open, onClose, onPosted, onOpenPayment } = props;
  const s = useErpScreen("btr", props.lang);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [branding, setBranding] = useState<DocumentBranding | null>(null);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/transfer?lang=${encodeURIComponent(s.lang)}`, { credentials: "include", cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) throw new Error(body?.error?.message || "");
      if (mine === seq.current) setPreview(body.data as Preview);
    } catch (e) {
      if (mine === seq.current) setError((e instanceof Error && e.message) || s.t("load_failed", "The transfer details could not be loaded."));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [orderId, s]);

  useEffect(() => {
    if (!open || !orderId) return;
    setPreview(null);
    setError(null);
    void load();
    return () => { seq.current++; };
  }, [open, orderId, load]);

  const form = useMemo<Record<string, any>>(() => order?.form_data?.form ?? {}, [order]);
  useEffect(() => {
    if (!open || !orderId) return;
    let alive = true;
    setBranding(null);
    resolveDocumentBranding({ countryId: form.countryId || null, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null }, s.lang).then((b) => { if (alive) setBranding(b); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one lookup per opened bill, not per refreshed row
  }, [open, orderId, s.lang]);

  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !posting) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
  }, [open, onClose, posting]);

  // ── the document ──
  const { design } = useFormDesign(PURCHASE_BILL_FORM_KEY, open);
  const bill = useMemo(() => (preview ? bookingMoney(order ?? {}, preview.originalAmount) : null), [order, preview]);
  const make = useCallback((o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => (preview && bill ? renderPurchaseBill({ lang: (o.lang || s.lang) as never, order: order ?? {}, preview, history: preview.history ?? null, bill, finalCurrency, branding, orientation: o.orientation, design: o.design ?? design }) : ""), [preview, bill, order, finalCurrency, branding, design, s.lang]);
  const html = useMemo(() => make({ orientation: "portrait" }).replace("</head>", "<style>html,body{-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important}</style></head>"), [make]);
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(1123);
  const [zoom, setZoom] = useState(1);
  const watch = useRef<ResizeObserver | null>(null);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const measure = () => { setHeight(Math.max(1123, doc.documentElement.scrollHeight)); if (holder.current) setZoom(Math.min(1, holder.current.clientWidth / A4_PAGE_WIDTH_PX || 1)); };
    measure();
    watch.current?.disconnect();
    if (typeof ResizeObserver !== "undefined") { watch.current = new ResizeObserver(measure); watch.current.observe(doc.body); if (holder.current) watch.current.observe(holder.current); }
  };
  useEffect(() => () => watch.current?.disconnect(), []);

  if (!open) return null;

  const print = () => printStore.openPrint(make({}), `${s.t("doc_title", "Purchase bill")} — ${billNo}`, { lang: s.lang, formKey: PURCHASE_BILL_FORM_KEY, drawsDesign: true, rebuild: (o) => make(o as never) });

  const confirm = async () => {
    if (!preview?.canPost || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/transfer`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `ledger-transfer-${orderId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
        body: JSON.stringify({ paymentType: preview.paymentType }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) throw new Error(body?.error?.message || s.t("post_failed", "The transfer failed. Nothing was posted twice."));
      onPosted();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPosting(false);
    }
  };

  const posted = Boolean(preview?.alreadyPosted);
  const canGo = Boolean(preview?.canPost) && !posted;
  const h = preview?.history ?? null;
  const unsure = posted && h?.evidence === "unverified";
  const billNo = preview?.billNo || order?.purchaseBookingOrderNumber || order?.purchase_order_no || "";

  let body: ReactNode = null;
  if (preview && bill) {
    const row = order ?? {};
    const m = bill!;
    const base = (v: number) => toBaseAmount(v, preview.rate, preview.operator);
    const rate = `${preview.operator === "/" ? "÷" : "×"} ${preview.rate}`;
    const stages = bookingStages({ order: row, transferred: posted, money: m, history: h });
    const cond = m.condition === "credit" ? s.t("credit", "Credit") : m.condition === "other" ? preview.paymentType || "—" : `${m.condition === "endorsement" ? s.t("endorsement", "Endorsement") : s.t("advance", "Advance")}${m.advancePercent ? ` ${m.advancePercent}%` : ""}`;
    const advanceDue = resolveAgreedDueDate(row, "advance"), restDue = resolveAgreedDueDate(row, m.condition === "credit" ? "credit" : "remaining");
    const payRows: Array<[string, string, number, "" | "red" | "green"]> = [
      [s.t("total_bill", "Total bill"), "", m.total, ""],
      ...(m.advancePercent ? [[s.t("advance", "Advance"), `${m.advancePercent}%`, m.advanceAgreed, ""] as [string, string, number, ""]] : []),
      [s.t("paid_so_far", "Paid so far"), "", m.paid, m.paid > 0 ? "green" : ""],
      [m.condition === "credit" ? s.t("credit_to_pay", "Credit to pay") : s.t("remaining", "Remaining"), "", m.remaining, m.remaining > 0 ? "red" : ""],
    ];
    const stageLabel: Record<StageKey, string> = { transfer: s.t("st_transfer", "Transfer"), advance: s.t("advance", "Advance"), remaining: m.condition === "credit" ? s.t("st_remaining_credit", "Remaining (credit)") : s.t("remaining", "Remaining"), loading: s.t("st_loading", "Loading"), final: s.t("st_final", "Final"), expenses: s.t("st_expenses", "Expenses") };
    const stageState = (st: StageState, k: StageKey, count = 0) => ({ here: s.t("is_here", "Bill is here"), done: k === "loading" ? s.t("is_received", "Received") : k === "final" ? s.t("is_complete", "Complete") : s.t("is_paid", "Paid"), not_needed: s.t("is_not_needed", "Not needed"), in_progress: `${count} ${s.t("loadings", "loadings")}`, recorded: `${count} ${s.t("expense_bills", "expense bills")}`, waiting: k === "loading" || k === "expenses" ? s.t("not_started", "Not started") : s.t("is_waiting", "Waiting") } as Record<StageState, string>)[st];
    const where = billPlace(row, m, h?.loadings ?? []);
    const atPayment = stages.find((x) => x.state === "here" && x.key !== "transfer");
    const card = "overflow-hidden rounded-lg bg-white";
    const cardTitle = "flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-[14px] font-bold";
    const event = (icon: ReactNode, tone: string, title: string, lines: ReactNode[], last = false) => (
      <li className="flex gap-2.5">
        <span className="flex flex-col items-center"><span className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-white ${tone}`}>{icon}</span>{!last && <span className="min-h-[8px] w-px flex-1 bg-slate-300" />}</span>
        <span className={`min-w-0 text-[13px] leading-[18px] ${last ? "" : "pb-2"}`}><b className="block">{title}</b>{lines.filter(Boolean).map((l, i) => <span key={i} className="block break-words text-slate-600">{l}</span>)}</span>
      </li>
    );
    const serials = h?.posting ? ([[s.t("serial_group", "Group"), h.posting.superAdminSerial], [s.t("serial_country", "Country"), h.posting.countrySerial], [s.t("serial_branch", "Branch"), h.posting.branchSerial]] as const).filter(([, v]) => v) : [];

    body = (
      <div data-testid="transfer-layout" className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 px-2 pb-6 sm:px-4 lg:flex-row lg:items-start lg:justify-center">
        {/* the bill: the same document Print sends, in the template chosen for it */}
        <article data-testid="transfer-sheet" aria-label={s.t("bill", "Bill")} className="mx-auto w-full min-w-0 max-w-[794px] overflow-hidden rounded-sm bg-white shadow-lg shadow-black/30 lg:mx-0 lg:w-[794px] lg:flex-none">
          <div ref={holder}><iframe ref={frame} title={`${s.t("doc_title", "Purchase bill")} ${billNo}`} srcDoc={withGroupSeal(html)} sandbox="allow-same-origin" onLoad={fit} data-testid="transfer-frame" className="block border-0 bg-white" style={{ width: A4_PAGE_WIDTH_PX, height, zoom }} /></div>
        </article>

        {/* beside it (under it on a phone or tablet): the button and three small boxes, their top on the paper's top */}
        <aside className="mx-auto flex w-full min-w-0 max-w-[794px] flex-col gap-2.5 text-[13px] text-slate-900 lg:sticky lg:top-[50px] lg:mx-0 lg:max-h-[calc(100vh-58px)] lg:w-[360px] lg:shrink-0 lg:overflow-y-auto">
          {posted ? (
            <div role="status" data-testid="transfer-done" className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-center text-[15px] font-bold text-white ${unsure ? "bg-amber-700" : "bg-green-800"}`}>{unsure ? <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> : <Check className="h-4 w-4 shrink-0" aria-hidden />}{unsure ? s.t("posted_unverified", "Posted, but the entry needs checking") : s.t("transferred", "Transferred")}</div>
          ) : (
            <button type="button" data-testid="transfer-confirm" onClick={() => void confirm()} disabled={!canGo || posting} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-3 text-[15px] font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-slate-400">{posting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowLeftRight className="h-4 w-4" aria-hidden />}{posting ? s.t("posting", "Posting…") : s.t("confirm", "Confirm transfer")}</button>
          )}
          {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-900">{error}</div>}
          {!posted && preview.blockers.length > 0 && <ul data-testid="transfer-blockers" className="list-disc space-y-1 rounded-lg border border-amber-400 bg-amber-50 py-2 pe-3 ps-7 font-semibold text-amber-950">{preview.blockers.map((b) => { const k = BLOCKER_KEYS.find(([part]) => b.includes(part)); return <li key={b}>{k ? s.t(k[1], b) : b}</li>; })}</ul>}

          <section className={card} data-testid="transfer-payment">
            <h2 className={cardTitle}>{s.t("payment_details", "Payment details")}<span className="rounded bg-blue-700 px-2 py-0.5 text-[12px] text-white">{cond}</span></h2>
            <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 rtl:divide-x-reverse">{([[s.t("purchase", "Purchase"), <CurrencyName key="p" code={preview.currency} />], [s.t("exchange", "Exchange"), <bdi key="x" dir="ltr">{rate}</bdi>], [s.t("st_final", "Final"), <CurrencyName key="f" code={finalCurrency} />]] as Array<[string, ReactNode]>).map(([k, v]) => <div key={k} className="px-3 py-1.5"><div className="text-[12px] text-slate-600">{k}</div><b>{v}</b></div>)}</div>
            <table data-no-cards className="!table w-full border-collapse tabular-nums"><thead><tr className="bg-slate-100"><th className="px-3 py-1.5 text-start">{s.t("payment", "Payment")}</th><th className="px-2 py-1.5 !text-end"><CurrencyName code={preview.currency} /></th><th className="px-3 py-1.5 !text-end"><CurrencyName code={finalCurrency} /></th></tr></thead><tbody>
              {payRows.map(([k, p, v, tone], i) => <tr key={i} className={`border-t border-slate-200 font-bold ${tone === "red" ? "bg-red-100 text-red-800" : tone === "green" ? "text-green-800" : ""}`}><td className="px-3 py-1.5">{k} {p && <span className="font-normal text-slate-600">{p}</span>}</td><td className="px-2 py-1.5 text-end">{money(v)}</td><td className="px-3 py-1.5 text-end">{money(base(v))}</td></tr>)}
            </tbody></table>
            <dl className="space-y-1 border-t border-slate-200 px-3 py-2">{([...(m.advancePercent ? [h?.lastAdvanceOn ? [s.t("advance_paid_on", "Advance paid on"), day(h.lastAdvanceOn)] : [s.t("advance_by", "Advance pay by"), advanceDue ? day(advanceDue) : null]] : []), [m.condition === "credit" ? s.t("credit_by", "Credit pay by") : s.t("remaining_by", "Remaining pay by"), restDue ? day(restDue) : null]] as Array<[string, string | null]>).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600">{k}</dt><dd className="font-bold">{v ? <bdi dir="ltr">{v}</bdi> : s.t("not_set", "Not set")}</dd></div>)}</dl>
          </section>

          <section className={card} data-testid="transfer-history">
            <h2 className={cardTitle}>{s.t("history", "Transfer history")}</h2>
            {!h ? <p className="px-3 py-2 text-slate-600">{s.t("history_failed", "The history could not be read.")}</p> : (
              <ol className="px-3 py-2.5">
                {event(<Pencil className="h-3 w-3" aria-hidden />, "bg-slate-700", s.t("ev_saved", "Booking saved"), [<><bdi>{h.createdBy || "—"}</bdi>, <bdi dir="ltr">{day(h.createdAt)}</bdi></>])}
                {!posted ? event(<Clock className="h-3 w-3" aria-hidden />, "bg-amber-700", s.t("ev_waiting", "Waiting for transfer"), [s.t("ev_waiting_note", "Nothing is posted to the ledger yet")], true) : <>
                  {event(<ArrowLeftRight className="h-3 w-3" aria-hidden />, "bg-blue-700", s.t("ev_posted", "Transferred to ledger"), [<><bdi>{h.posting?.postedBy || "—"}</bdi>, <bdi dir="ltr">{dayTime(h.posting?.postedAt ?? null)}</bdi></>, <bdi key="a" dir="ltr">DR {preview.debit?.code || "—"} · CR {preview.credit?.code || "—"}</bdi>])}
                  {event(<FileText className="h-3 w-3" aria-hidden />, "bg-blue-700", s.t("ev_serials", "Serial numbers (DR and CR)"), serials.length ? serials.map(([k, v]) => <span key={k}>{k}: <bdi dir="ltr">{v}</bdi></span>) : ["—"])}
                  {event(h.editedAfterTransfer ? <AlertTriangle className="h-3 w-3" aria-hidden /> : <Check className="h-3 w-3" aria-hidden />, h.editedAfterTransfer ? "bg-amber-700" : "bg-green-800", h.editedAfterTransfer ? s.t("ev_edited", "Edited after transfer") : s.t("is_complete", "Complete"), [h.editedAfterTransfer ? null : s.t("ev_not_edited", "Not edited after transfer")], true)}
                </>}
              </ol>
            )}
          </section>

          <section className={card} data-testid="transfer-position">
            <h2 className={cardTitle}>{s.t("where", "Where is this bill now?")}</h2>
            {h && <p data-testid="transfer-place" className="bg-blue-50 px-3 py-2 font-bold text-blue-900">{placeSentence(s.lang, where.place, { ...where, unit: localizeUom(s.lang, where.unit) })}</p>}
            <ul>{stages.map((x) => { const here = x.state === "here", ok = x.state === "done" || x.state === "not_needed" || x.state === "recorded"; return (
              <li key={x.key} data-stage={x.key} data-state={x.state} className={`flex min-h-[34px] items-center gap-2.5 border-t border-slate-200 px-3 py-1 first:border-t-0 ${here ? "bg-red-100 text-red-800" : ""}`}>
                {here ? <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> : ok ? <Check className="h-4 w-4 shrink-0 text-green-800" aria-hidden /> : <Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
                <span className="min-w-0 flex-1 leading-[18px]"><b>{stageLabel[x.key]}</b>{here && x.key !== "transfer" && <span className="block text-[12px]">{money(x.key === "advance" ? Math.max(0, m.advanceAgreed - Math.min(m.paid, m.advanceAgreed)) : m.remaining)} <CurrencyName code={preview.currency} /> {s.t("to_pay", "to pay")}</span>}{here && x.key === "transfer" && <span className="block text-[12px]">{s.t("press_red", "Press the red button")}</span>}</span>
                <b className={`text-[12px] ${here ? "" : ok ? "text-green-800" : "text-slate-600"}`}>{stageState(x.state, x.key, x.count)}</b>
              </li>); })}</ul>
            {atPayment && order && <div className="border-t border-slate-200 p-2"><button type="button" data-testid="transfer-open-payment" onClick={() => onOpenPayment(order)} className="min-h-[38px] w-full rounded-lg border border-blue-700 text-[13px] font-bold text-blue-800 hover:bg-blue-50">{s.t("open_payment", "Open its payment page")}</button></div>}
          </section>
        </aside>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`${s.t("title", "Transfer payment")} ${billNo}`} data-a4-viewer="" data-testid="booking-transfer" dir={s.dir} className="fixed inset-0 z-[200] !m-0 overflow-y-auto bg-slate-800">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-[1200px] items-center gap-2 bg-slate-800 px-2 py-2.5 text-white sm:px-4">
        <h1 className="min-w-0 flex-1 break-words text-[16px] font-bold leading-tight sm:text-[18px]">{s.t("title", "Transfer payment")} <bdi dir="ltr">{billNo}</bdi></h1>
        <button type="button" data-testid="transfer-print" disabled={!preview} onClick={print} className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-3.5 text-[13px] font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"><Printer className="h-4 w-4" aria-hidden />{s.tGlobal("common.print", "Print")}</button>
        <button type="button" ref={closeRef} data-testid="transfer-close" disabled={posting} onClick={onClose} aria-label={s.tGlobal("common.close", "Close")} className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white text-slate-900 hover:bg-slate-100 disabled:opacity-50"><X className="h-4 w-4" aria-hidden /></button>
      </header>
      {body ?? (
        <div className="mx-auto mt-16 max-w-md px-4 text-center text-[14px] font-semibold text-white">
          {loading || !error ? <span className="inline-flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" aria-hidden />{s.tGlobal("common.loading", "Loading...")}</span> : <div role="alert" className="space-y-3 rounded-lg bg-white p-4 text-red-900"><p>{error}</p><button type="button" onClick={() => { setError(null); void load(); }} className="min-h-[38px] rounded-lg border border-red-300 px-4 font-bold">{s.t("retry", "Try again")}</button></div>}
        </div>
      )}
    </div>
  );
}
