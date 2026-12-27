"use client";

/**
 * Transfer screen of a purchase booking. Owner, 27-Dec-2026: an app-style screen, not a printed sheet — one thin bar (Back, title with
 * date, status, ⋮ menu, close), three summary cards, DR | CR account panels, the goods table, loading / receiving, then payment details,
 * transfer history and where the bill is now. The formal letterhead bill is produced only by ⋮ Print / PDF (print preview + template).
 *
 * The button is the only thing here that writes. It shows the exact DR/CR posting first (the server's read-only preview) and posts it
 * once, through the same API as before, when the user presses it: RED while it can be posted, GREEN when it is already posted.
 * It is a separate step from Booking Save and from Loading Transfer.
 */
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowLeftRight, BookOpen, Check, Clock, Download, ExternalLink, FileText, LayoutTemplate, Loader2, MoreVertical, Pencil, Printer, X } from "lucide-react";
import { CurrencyName } from "@/components/i18n/currency-name";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeUom } from "@/lib/i18n/uom";
import { toBaseAmount } from "@/lib/purchases/fx-operator";
import { bookingGoods, bookingMoney, bookingStages, type AccountCard, type BookingTransferHistory, type StageKey, type StageState } from "@/lib/purchases/booking-position";
import type { LedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";
import { resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";
import { billPlace, day, figure, money, placeSentence, PURCHASE_BILL_FORM_KEY, renderPurchaseBill } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { useFormDesign } from "@/features/office-studio/use-form-design";
import { printStore } from "@/lib/store/print-store";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";

type Preview = LedgerTransferPreview & { history?: BookingTransferHistory | null };

const real = (v: unknown): v is string | number => v !== null && v !== undefined && !["", "-", "—"].includes(String(v).trim());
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

  // ── the document (Print / PDF only: the screen below is an app view, not a printed sheet) ──
  const { design } = useFormDesign(PURCHASE_BILL_FORM_KEY, open);
  const bill = useMemo(() => (preview ? bookingMoney(order ?? {}, preview.originalAmount) : null), [order, preview]);
  const make = useCallback((o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => (preview && bill ? withGroupSeal(renderPurchaseBill({ lang: (o.lang || s.lang) as never, order: order ?? {}, preview, history: preview.history ?? null, bill, finalCurrency, branding, orientation: o.orientation, design: o.design ?? design })) : ""), [preview, bill, order, finalCurrency, branding, design, s.lang]);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);

  if (!open) return null;

  const print = () => { setMenu(false); printStore.openPrint(make({}), `${s.t("doc_title", "Purchase bill")} — ${billNo}`, { lang: s.lang, formKey: PURCHASE_BILL_FORM_KEY, drawsDesign: true, rebuild: (o) => make(o as never) }); };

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
  const billDate = day(form.purchaseDate || order?.purchaseDate || order?.created_at || order?.createdAt);
  const fourSerials = [billNo, h?.billSerials.superAdmin, h?.billSerials.country, h?.billSerials.branch].filter((v) => v && String(v).trim()).join(" · ");
  const billHref = order?.id ? `/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(String(order.id))}&purchaseOrderNo=${encodeURIComponent(String(billNo))}` : "";
  const ledgerHref = preview?.debit?.id ? `/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(preview.debit.id)}` : "";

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
    const placeText = h ? placeSentence(s.lang, where.place, { ...where, unit: localizeUom(s.lang, where.unit) }) : "";
    const atPayment = stages.find((x) => x.state === "here" && x.key !== "transfer");
    const goods = bookingGoods(row);
    const many = goods.length > 1;
    const manualNo = form.manualBillNumber || form.manual_bill_number || form.billNo;
    const contractNo = form.purchaseContractNo || row.purchaseContractNo || row.purchase_contract_no;
    const loadPlace = [form.loadingPort, form.loadingCountry].filter(real).join(", ");
    const loadDate = day(form.loadingDate || form.expectedLoadingDate);
    const recvPlace = [form.receivedPort || form.receivingPort, form.receivingCountry || form.receivedCountry].filter(real).join(", ");
    const recvDate = day(form.receivingDate || form.receivedDate || form.arrivalDate);

    const panel = "min-w-0 rounded-lg border border-slate-200 bg-white";
    const panelTitle = "flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-[13px] font-bold text-[#0f2942]";
    const kv = (k: string, v: ReactNode, key?: string) => (v === null || v === undefined || v === "" ? null : <div key={key ?? k} className="flex items-baseline justify-between gap-3 py-0.5"><dt className="shrink-0 text-[12px] text-slate-500">{k}</dt><dd className="min-w-0 break-words text-end font-semibold">{v}</dd></div>);
    const event = (icon: ReactNode, tone: string, title: string, lines: ReactNode[], last = false) => (
      <li className="flex gap-2.5">
        <span className="flex flex-col items-center"><span className={`grid h-[20px] w-[20px] shrink-0 place-items-center rounded-full text-white ${tone}`}>{icon}</span>{!last && <span className="min-h-[8px] w-px flex-1 bg-slate-300" />}</span>
        <span className={`min-w-0 text-[12.5px] leading-[17px] ${last ? "" : "pb-2"}`}><b className="block">{title}</b>{lines.filter(Boolean).map((l, i) => <span key={i} className="block break-words text-slate-600">{l}</span>)}</span>
      </li>
    );
    const serials = h?.posting ? ([[s.t("serial_group", "Group"), h.posting.superAdminSerial], [s.t("serial_country", "Country"), h.posting.countrySerial], [s.t("serial_branch", "Branch"), h.posting.branchSerial]] as const).filter(([, v]) => v) : [];
    const account = (side: "DR" | "CR", role: string, a: LedgerTransferPreview["debit"], c: AccountCard | null | undefined, testId: string) => {
      const muted = [c?.phone, c?.email, c?.address].filter(real);
      return (
        <section className={panel} data-testid={testId}>
          <h2 className={panelTitle}><span><span className={`me-1.5 rounded px-1.5 py-0.5 text-[11px] text-white ${side === "DR" ? "bg-blue-700" : "bg-emerald-700"}`}>{side}</span>{role}</span></h2>
          <dl className="px-3 py-1.5 text-[12.5px]">
            <div className="pb-1 text-[14px] font-bold"><bdi>{a?.name || "—"}</bdi>{real(a?.code) && <span className="ms-2 text-[12px] font-semibold text-slate-500"><bdi dir="ltr">{a?.code}</bdi></span>}</div>
            {kv(s.t("account_number", "Account no."), c?.number && c.number !== a?.code ? <bdi dir="ltr">{c.number}</bdi> : null)}
            {kv(s.t("reference", "Reference"), c?.reference ? <bdi>{c.reference}</bdi> : null)}
            {kv(s.t("category", "Category"), c?.category ? <bdi>{c.category}</bdi> : null)}
            {kv(s.t("company", "Company"), c?.company ? <bdi>{c.company}</bdi> : null)}
            {kv(s.t("branch", "Branch"), [c?.branch, c?.city].filter(real).join(", ") || null)}
            {kv(s.t("serial_country", "Country"), c?.country ? <bdi>{c.country}</bdi> : null)}
            {kv(s.t("currency", "Currency"), c?.currency ? <CurrencyName code={c.currency} /> : null)}
            {muted.length > 0 && <p className="mt-1 break-words border-t border-slate-100 pt-1 text-[11.5px] text-slate-500">{muted.map((x, i) => <span key={i}>{i > 0 && " · "}<bdi>{x}</bdi></span>)}</p>}
          </dl>
        </section>
      );
    };
    const th = "border border-slate-300 bg-slate-100 px-2 py-1.5 text-[12px] font-bold text-slate-700";
    const td = "border border-slate-300 px-2 py-1.5 align-top";

    body = (
      <div data-testid="transfer-layout" className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 px-2 pb-6 pt-3 text-[13px] text-slate-900 sm:px-4">
        {/* three summary cards: this bill, its amounts, its status */}
        <div data-testid="transfer-cards" className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <section className={panel} data-testid="transfer-card-bill">
            <h2 className={panelTitle}>{s.t("bill", "Bill")}<FileText className="h-4 w-4 text-blue-700" aria-hidden /></h2>
            <dl className="px-3 py-1.5">
              {kv(s.t("bill_no", "Bill no."), <bdi dir="ltr">{billNo}</bdi>)}
              {kv(s.t("date", "Date"), billDate ? <bdi dir="ltr">{billDate}</bdi> : null)}
              {kv(s.t("type", "Type"), s.t("booking", "Booking"))}
              {kv(s.t("bill_no", "Bill no."), manualNo && manualNo !== billNo ? <bdi dir="ltr">{manualNo}</bdi> : null, "manual")}
              {kv(s.t("contract_no", "Contract no."), real(contractNo) ? <bdi dir="ltr">{contractNo}</bdi> : null)}
              {kv(s.t("payment", "Payment"), cond)}
            </dl>
          </section>
          <section className={panel} data-testid="transfer-card-amounts">
            <h2 className={panelTitle}>{s.t("amounts", "Amounts")}<ArrowLeftRight className="h-4 w-4 text-blue-700" aria-hidden /></h2>
            <dl className="px-3 py-1.5 tabular-nums">
              {kv(s.t("purchase", "Purchase"), <><bdi dir="ltr">{money(m.total)}</bdi> <CurrencyName code={preview.currency} /></>)}
              {kv(s.t("exchange", "Exchange"), <bdi dir="ltr">{rate}</bdi>)}
              {kv(s.t("st_final", "Final"), <><bdi dir="ltr">{money(base(m.total))}</bdi> <CurrencyName code={finalCurrency} /></>)}
              {m.advancePercent ? kv(s.t("advance", "Advance"), <bdi dir="ltr">{m.advancePercent}%</bdi>) : null}
              {kv(s.t("paid_so_far", "Paid so far"), <span className={m.paid > 0 ? "text-green-800" : ""}><bdi dir="ltr">{money(m.paid)}</bdi></span>)}
              {kv(m.condition === "credit" ? s.t("credit_to_pay", "Credit to pay") : s.t("remaining", "Remaining"), <span className={m.remaining > 0 ? "text-red-700" : ""}><bdi dir="ltr">{money(m.remaining)}</bdi></span>)}
            </dl>
          </section>
          <section className={panel} data-testid="transfer-card-status">
            <h2 className={panelTitle}>{s.t("status", "Status")}{posted ? <Check className="h-4 w-4 text-green-700" aria-hidden /> : <Clock className="h-4 w-4 text-amber-700" aria-hidden />}</h2>
            <dl className="px-3 py-1.5">
              {kv(s.t("where", "Where is this bill now?"), placeText || null)}
              {kv(s.t("st_loading", "Loading"), `${h?.loadings.length ?? 0} ${s.t("loadings", "loadings")}`)}
              {kv(s.t("transferred_on", "Transferred on"), posted ? <bdi dir="ltr">{dayTime(h?.posting?.postedAt ?? null)}</bdi> : s.t("not_transferred", "Not transferred yet"))}
              {posted ? kv(s.t("transferred_by", "Transferred by"), <bdi>{h?.posting?.postedBy || "—"}</bdi>) : null}
            </dl>
          </section>
        </div>

        {/* the one button that writes */}
        {posted ? (
          <div role="status" data-testid="transfer-done" className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-3 text-center text-[14px] font-bold text-white ${unsure ? "bg-amber-700" : "bg-green-800"}`}>{unsure ? <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> : <Check className="h-4 w-4 shrink-0" aria-hidden />}{unsure ? s.t("posted_unverified", "Posted, but the entry needs checking") : s.t("transferred", "Transferred")}</div>
        ) : (
          <button type="button" data-testid="transfer-confirm" onClick={() => void confirm()} disabled={!canGo || posting} className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-3 text-[14px] font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-slate-400">{posting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowLeftRight className="h-4 w-4" aria-hidden />}{posting ? s.t("posting", "Posting…") : s.t("confirm", "Confirm transfer")}</button>
        )}
        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-900">{error}</div>}
        {!posted && preview.blockers.length > 0 && <ul data-testid="transfer-blockers" className="list-disc space-y-1 rounded-lg border border-amber-400 bg-amber-50 py-2 pe-3 ps-7 font-semibold text-amber-950">{preview.blockers.map((b) => { const k = BLOCKER_KEYS.find(([part]) => b.includes(part)); return <li key={b}>{k ? s.t(k[1], b) : b}</li>; })}</ul>}

        {/* DR | CR */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {account("DR", s.t("purchase_account", "Purchase account"), preview.debit, h?.accounts.debit, "transfer-debit")}
          {account("CR", s.t("sales_account", "Sales account"), preview.credit, h?.accounts.credit, "transfer-credit")}
        </div>

        {/* goods: full grid, numbers to the end, no total row */}
        <section className={panel} data-testid="transfer-goods">
          <h2 className={panelTitle}>{s.t("goods", "Goods")}</h2>
          <div className="overflow-x-auto p-2">
            <table data-no-cards className="!table w-full min-w-[720px] border-collapse tabular-nums">
              <thead><tr>
                <th className={`${th} w-8 text-center`}>#</th>
                <th className={`${th} text-start`}>{s.t("goods", "Goods")}<span className="block text-[11px] font-normal text-slate-500">{s.t("brand_size_origin", "Brand, size, origin")}</span></th>
                <th className={`${th} !text-end`}>{s.t("quantity", "Quantity")}</th>
                <th className={`${th} !text-end`}>{s.t("gross", "Gross")}</th>
                <th className={`${th} !text-end`}>{s.t("net_kg", "Net (KG)")}</th>
                <th className={`${th} !text-end`}>{s.t("purchase_amount", "Purchase amount")} <CurrencyName code={preview.currency} /></th>
                <th className={`${th} !text-end`}>{s.t("exchange_rate", "Exchange rate")}</th>
                <th className={`${th} !text-end`}>{s.t("final_amount", "Final amount")} <CurrencyName code={finalCurrency} /></th>
              </tr></thead>
              <tbody>{goods.map((g, k) => { const amount = g.amount || (!many ? preview.originalAmount : 0); return (
                <tr key={k}>
                  <td className={`${td} text-center`}>{k + 1}</td>
                  <td className={`${td} text-start`}><b className="block"><bdi>{g.name || "—"}</bdi></b>{[g.brand, g.size, g.origin].filter(real).length > 0 && <span className="block text-[11.5px] text-slate-500"><bdi>{[g.brand, g.size, g.origin].filter(real).join(", ")}</bdi></span>}</td>
                  <td className={`${td} text-end`}><bdi dir="ltr">{figure(g.quantity)}</bdi> <span className="text-slate-500">{localizeUom(s.lang, g.unit)}</span></td>
                  <td className={`${td} text-end`}><bdi dir="ltr">{figure(g.gross)}</bdi></td>
                  <td className={`${td} text-end`}><bdi dir="ltr">{figure(g.net)}</bdi></td>
                  <td className={`${td} text-end font-semibold`}><bdi dir="ltr">{money(amount)}</bdi></td>
                  <td className={`${td} text-end`}><bdi dir="ltr">{rate}</bdi></td>
                  <td className={`${td} text-end font-semibold`}><bdi dir="ltr">{money(!many ? preview.baseAmount : base(g.amount))}</bdi></td>
                </tr>); })}</tbody>
            </table>
          </div>
        </section>

        {/* loading / receiving */}
        <section className={panel} data-testid="transfer-loading">
          <h2 className={panelTitle}>{s.t("loading_receiving", "Loading / Receiving")}</h2>
          <dl className="grid grid-cols-1 gap-x-6 px-3 py-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {kv(s.t("st_loading", "Loading"), loadPlace || "—")}
            {kv(s.t("loading_date", "Loading date"), loadDate ? <bdi dir="ltr">{loadDate}</bdi> : "—")}
            {kv(s.t("receiving", "Receiving"), recvPlace || "—")}
            {kv(s.t("receiving_date", "Receiving date"), recvDate ? <bdi dir="ltr">{recvDate}</bdi> : "—")}
          </dl>
          <div className="overflow-x-auto px-2 pb-2">
            {!h ? <p className="px-1 py-1 text-slate-600">{s.t("history_failed", "The history could not be read.")}</p> : h.loadings.length === 0 ? <p className="px-1 py-1 text-slate-600">{s.t("no_loadings", "Nothing is loaded on this bill yet.")}</p> : (
              <table data-no-cards className="!table w-full min-w-[560px] border-collapse tabular-nums">
                <thead><tr><th className={`${th} w-8 text-center`}>#</th><th className={`${th} text-start`}>{s.t("loading_no", "Loading no.")}</th><th className={`${th} text-start`}>{s.t("container", "Container")}</th><th className={`${th} text-start`}>{s.t("date", "Date")}</th><th className={`${th} !text-end`}>{s.t("quantity", "Quantity")}</th><th className={`${th} text-start`}>{s.t("receiving", "Receiving")}</th></tr></thead>
                <tbody>{h.loadings.map((l, k) => (
                  <tr key={`${l.no}-${k}`}>
                    <td className={`${td} text-center`}>{k + 1}</td>
                    <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{l.no}</bdi></td>
                    <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{l.container || "—"}</bdi></td>
                    <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{day(l.on) || "—"}</bdi></td>
                    <td className={`${td} text-end`}><bdi dir="ltr">{figure(l.quantity)}</bdi> <span className="text-slate-500">{localizeUom(s.lang, where.unit)}</span></td>
                    <td className={`${td} ${l.received ? "text-green-800" : "text-amber-800"} font-semibold`}>{l.received ? <>{s.t("is_received", "Received")}{l.receivedOn && <>, <bdi dir="ltr">{day(l.receivedOn)}</bdi></>}</> : s.t("is_waiting", "Waiting")}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
        </section>

        {/* payment details · transfer history · where is the bill now */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <section className={panel} data-testid="transfer-payment">
            <h2 className={panelTitle}>{s.t("payment_details", "Payment details")}<span className="rounded bg-blue-700 px-2 py-0.5 text-[11px] text-white">{cond}</span></h2>
            <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 rtl:divide-x-reverse">{([[s.t("purchase", "Purchase"), <CurrencyName key="p" code={preview.currency} />], [s.t("exchange", "Exchange"), <bdi key="x" dir="ltr">{rate}</bdi>], [s.t("st_final", "Final"), <CurrencyName key="f" code={finalCurrency} />]] as Array<[string, ReactNode]>).map(([k, v]) => <div key={k} className="px-3 py-1"><div className="text-[11.5px] text-slate-500">{k}</div><b>{v}</b></div>)}</div>
            <div className="overflow-x-auto"><table data-no-cards className="!table w-full border-collapse tabular-nums"><thead><tr className="bg-slate-100"><th className="px-3 py-1 text-start text-[12px]">{s.t("payment", "Payment")}</th><th className="px-2 py-1 !text-end text-[12px]"><CurrencyName code={preview.currency} /></th><th className="px-3 py-1 !text-end text-[12px]"><CurrencyName code={finalCurrency} /></th></tr></thead><tbody>
              {payRows.map(([k, p, v, tone], i) => <tr key={i} className={`border-t border-slate-200 font-bold ${tone === "red" ? "bg-red-50 text-red-800" : tone === "green" ? "text-green-800" : ""}`}><td className="px-3 py-1">{k} {p && <span className="font-normal text-slate-600">{p}</span>}</td><td className="px-2 py-1 text-end"><bdi dir="ltr">{money(v)}</bdi></td><td className="px-3 py-1 text-end"><bdi dir="ltr">{money(base(v))}</bdi></td></tr>)}
            </tbody></table></div>
            <dl className="space-y-0.5 border-t border-slate-200 px-3 py-1.5">{([...(m.advancePercent ? [h?.lastAdvanceOn ? [s.t("advance_paid_on", "Advance paid on"), day(h.lastAdvanceOn)] : [s.t("advance_by", "Advance pay by"), advanceDue ? day(advanceDue) : null]] : []), [m.condition === "credit" ? s.t("credit_by", "Credit pay by") : s.t("remaining_by", "Remaining pay by"), restDue ? day(restDue) : null]] as Array<[string, string | null]>).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="font-bold">{v ? <bdi dir="ltr">{v}</bdi> : s.t("not_set", "Not set")}</dd></div>)}</dl>
          </section>

          <section className={panel} data-testid="transfer-history">
            <h2 className={panelTitle}>{s.t("history", "Transfer history")}</h2>
            {!h ? <p className="px-3 py-2 text-slate-600">{s.t("history_failed", "The history could not be read.")}</p> : (
              <ol className="px-3 py-2">
                {event(<Pencil className="h-3 w-3" aria-hidden />, "bg-slate-700", s.t("ev_saved", "Booking saved"), [<><bdi>{h.createdBy || "—"}</bdi>, <bdi dir="ltr">{day(h.createdAt)}</bdi></>])}
                {!posted ? event(<Clock className="h-3 w-3" aria-hidden />, "bg-amber-700", s.t("ev_waiting", "Waiting for transfer"), [s.t("ev_waiting_note", "Nothing is posted to the ledger yet")], true) : <>
                  {event(<ArrowLeftRight className="h-3 w-3" aria-hidden />, "bg-blue-700", s.t("ev_posted", "Transferred to ledger"), [<><bdi>{h.posting?.postedBy || "—"}</bdi>, <bdi dir="ltr">{dayTime(h.posting?.postedAt ?? null)}</bdi></>, <bdi key="a" dir="ltr">DR {preview.debit?.code || "—"} · CR {preview.credit?.code || "—"}</bdi>])}
                  {event(<FileText className="h-3 w-3" aria-hidden />, "bg-blue-700", s.t("ev_serials", "Serial numbers (DR and CR)"), serials.length ? serials.map(([k, v]) => <span key={k}>{k}: <bdi dir="ltr">{v}</bdi></span>) : ["—"])}
                  {event(h.editedAfterTransfer ? <AlertTriangle className="h-3 w-3" aria-hidden /> : <Check className="h-3 w-3" aria-hidden />, h.editedAfterTransfer ? "bg-amber-700" : "bg-green-800", h.editedAfterTransfer ? s.t("ev_edited", "Edited after transfer") : s.t("is_complete", "Complete"), [h.editedAfterTransfer ? null : s.t("ev_not_edited", "Not edited after transfer")], true)}
                </>}
              </ol>
            )}
          </section>

          <section className={panel} data-testid="transfer-position">
            <h2 className={panelTitle}>{s.t("where", "Where is this bill now?")}</h2>
            {h && <p data-testid="transfer-place" className="bg-blue-50 px-3 py-1.5 font-bold text-blue-900">{placeText}</p>}
            <ul>{stages.map((x) => { const here = x.state === "here", ok = x.state === "done" || x.state === "not_needed" || x.state === "recorded"; return (
              <li key={x.key} data-stage={x.key} data-state={x.state} className={`flex min-h-[30px] items-center gap-2.5 border-t border-slate-200 px-3 py-1 first:border-t-0 ${here ? "bg-red-50 text-red-800" : ""}`}>
                {here ? <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> : ok ? <Check className="h-4 w-4 shrink-0 text-green-800" aria-hidden /> : <Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
                <span className="min-w-0 flex-1 leading-[17px]"><b>{stageLabel[x.key]}</b>{here && x.key !== "transfer" && <span className="block text-[12px]"><bdi dir="ltr">{money(x.key === "advance" ? Math.max(0, m.advanceAgreed - Math.min(m.paid, m.advanceAgreed)) : m.remaining)}</bdi> <CurrencyName code={preview.currency} /> {s.t("to_pay", "to pay")}</span>}{here && x.key === "transfer" && <span className="block text-[12px]">{s.t("press_red", "Press the red button")}</span>}</span>
                <b className={`text-[12px] ${here ? "" : ok ? "text-green-800" : "text-slate-600"}`}>{stageState(x.state, x.key, x.count)}</b>
              </li>); })}</ul>
            {atPayment && order && <div className="border-t border-slate-200 p-2"><button type="button" data-testid="transfer-open-payment" onClick={() => onOpenPayment(order)} className="min-h-[36px] w-full rounded-lg border border-blue-700 text-[13px] font-bold text-blue-800 hover:bg-blue-50">{s.t("open_payment", "Open its payment page")}</button></div>}
          </section>
        </div>
      </div>
    );
  }

  const item = "flex w-full items-center gap-2 px-3 py-2 text-start text-[13px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50";
  return (
    <div role="dialog" aria-modal="true" aria-label={`${s.t("title", "Transfer payment")} ${billNo}`} data-testid="booking-transfer" dir={s.dir} className="fixed inset-0 z-[200] !m-0 overflow-y-auto bg-slate-100">
      {/* one thin bar: Back → title + date (hover: the 4 numbers) → status → ⋮ → ✕ */}
      <header className="sticky top-0 z-10 bg-[#0f2942] text-white shadow">
        <div className="mx-auto flex w-full max-w-[1200px] items-center gap-2 px-2 py-1.5 sm:px-4">
          <button type="button" data-testid="transfer-back" disabled={posting} onClick={onClose} aria-label={s.t("back", "Back")} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-50"><ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /><span className="hidden sm:inline">{s.t("back", "Back")}</span></button>
          <div className="min-w-0 flex-1 leading-tight" title={fourSerials || undefined} data-testid="transfer-title">
            <h1 className="break-words text-[14px] font-bold sm:text-[15px]">{s.t("title", "Transfer payment")} · <bdi dir="ltr" className="whitespace-nowrap">{billNo}</bdi></h1>
            {billDate && <div className="text-[11px] text-blue-100"><bdi dir="ltr">{billDate}</bdi></div>}
          </div>
          {preview && <span data-testid="transfer-status" className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${posted ? (unsure ? "bg-amber-500 text-slate-900" : "bg-green-600 text-white") : "bg-red-600 text-white"}`}>{posted ? s.t("transferred", "Transferred") : s.t("pending", "Pending")}</span>}
          <div className="relative" ref={menuRef}>
            <button type="button" data-testid="transfer-menu" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)} aria-label={s.t("more", "More actions")} className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10"><MoreVertical className="h-4 w-4" aria-hidden /></button>
            {menu && (
              <div role="menu" className="absolute end-0 top-9 z-20 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-slate-900 shadow-xl">
                <button type="button" role="menuitem" data-testid="transfer-print" disabled={!preview} onClick={print} className={item}><Printer className="h-4 w-4" aria-hidden />{s.tGlobal("common.print", "Print")}</button>
                <button type="button" role="menuitem" data-testid="transfer-pdf" disabled={!preview} onClick={print} className={item}><Download className="h-4 w-4" aria-hidden />{s.t("save_pdf", "Save as PDF")}</button>
                <a role="menuitem" data-testid="transfer-template" href="/dashboard/office-studio/templates" className={item}><LayoutTemplate className="h-4 w-4" aria-hidden />{s.t("invoice_template", "Invoice template")}</a>
                {billHref && <a role="menuitem" data-testid="transfer-open-bill" href={billHref} className={item}><ExternalLink className="h-4 w-4" aria-hidden />{s.t("open_bill", "Open bill")}</a>}
                {ledgerHref && <a role="menuitem" data-testid="transfer-open-ledger" href={ledgerHref} className={item}><BookOpen className="h-4 w-4" aria-hidden />{s.t("open_ledger", "Open ledger")}</a>}
              </div>
            )}
          </div>
          <button type="button" ref={closeRef} data-testid="transfer-close" disabled={posting} onClick={onClose} aria-label={s.tGlobal("common.close", "Close")} className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-50"><X className="h-4 w-4" aria-hidden /></button>
        </div>
      </header>
      {body ?? (
        <div className="mx-auto mt-16 max-w-md px-4 text-center text-[14px] font-semibold text-slate-700">
          {loading || !error ? <span className="inline-flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" aria-hidden />{s.tGlobal("common.loading", "Loading...")}</span> : <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-white p-4 text-red-900"><p>{error}</p><button type="button" onClick={() => { setError(null); void load(); }} className="min-h-[38px] rounded-lg border border-red-300 px-4 font-bold">{s.t("retry", "Try again")}</button></div>}
        </div>
      )}
    </div>
  );
}
