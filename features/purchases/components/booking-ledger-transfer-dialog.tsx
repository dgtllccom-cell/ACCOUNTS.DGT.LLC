"use client";

/**
 * Transfer screen of a purchase booking, in the owner's one transfer template (approved demo, 28-Dec-2026): the same window as the sales
 * transfer. The formal letterhead bill is produced by Print / PDF (print preview + template).
 *
 * The button is the only thing here that writes. It shows the exact DR/CR posting first (the server's read-only preview) and posts it
 * once, through the same API as before, when the user presses it: RED while it can be posted, GREEN when it is already posted.
 * It is a separate step from Booking Save and from Loading Transfer.
 */
import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RecordWindow, type RecordSide } from "@/components/design/record-view";
import { TransferWindow } from "@/components/bill-check/transfer-window";
import { transferView, type TransferAccount } from "@/lib/reports/transfer-view";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeUom } from "@/lib/i18n/uom";
import { toBaseAmount } from "@/lib/purchases/fx-operator";
import { bookingGoods, bookingMoney, bookingStages, type AccountCard, type BookingTransferHistory, type StageKey } from "@/lib/purchases/booking-position";
import type { LedgerTransferPreview } from "@/lib/purchases/ledger-transfer-preview";
import { resolveAgreedDueDate } from "@/lib/services/payment-due-tracking";
import { billPlace, day, figure, money, placeSentence, PURCHASE_BILL_FORM_KEY, renderPurchaseBill } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { useFormDesign } from "@/features/office-studio/use-form-design";
import { printStore } from "@/lib/store/print-store";
import { useContractDownloadGate } from "@/features/purchases/components/use-contract-download-gate";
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
  /** opened as the bill's View */
  viewing?: boolean;
  onEdit?: () => void;
}) {
  const { orderId, order, finalCurrency, open, onClose, onPosted, onOpenPayment } = props;
  const s = useErpScreen("btr", props.lang);
  const contractGate = useContractDownloadGate(orderId, open);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [branding, setBranding] = useState<DocumentBranding | null>(null);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  // ── the document (Print / PDF only: the screen below is an app view, not a printed sheet) ──
  const { design } = useFormDesign(PURCHASE_BILL_FORM_KEY, open);
  const bill = useMemo(() => (preview ? bookingMoney(order ?? {}, preview.originalAmount) : null), [order, preview]);
  const make = useCallback((o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => (preview && bill ? withGroupSeal(renderPurchaseBill({ lang: (o.lang || s.lang) as never, order: order ?? {}, preview, history: preview.history ?? null, bill, finalCurrency, branding, orientation: o.orientation, design: o.design ?? design })) : ""), [preview, bill, order, finalCurrency, branding, design, s.lang]);
  if (!open) return null;

  const print = () => { printStore.openPrint(make({}), `${s.t("doc_title", "Purchase bill")} — ${billNo}`, { lang: s.lang, formKey: PURCHASE_BILL_FORM_KEY, drawsDesign: true, rebuild: (o) => make(o as never) }); };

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
  const billHref = order?.id ? `/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(String(order.id))}&purchaseOrderNo=${encodeURIComponent(String(billNo))}` : "";
  const ledgerHref = preview?.debit?.id ? `/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(preview.debit.id)}` : "";

  const w = (k: string, en: string) => s.tGlobal(`rv.${k}`, en);
  const shell = { lang: s.lang, onClose, busy: posting, formKey: PURCHASE_BILL_FORM_KEY, testId: "booking-transfer" };
  if (!preview || !bill) {
    return <RecordWindow {...shell} view={{ title: s.t("title", "Transfer payment"), no: billNo, sub: billDate, status: s.t("pending", "Pending"), sections: [] }}>
      <div className="sc">{loading || !error ? <p role="status">{s.tGlobal("common.loading", "Loading...")}</p> : <div role="alert"><p>{error}</p><button type="button" className="lnk" onClick={() => { setError(null); void load(); }}>{s.t("retry", "Try again")}</button></div>}</div>
    </RecordWindow>;
  }

  const row = order ?? {}, m = bill, base = (v: number) => toBaseAmount(v, preview.rate, preview.operator);
  const stages = bookingStages({ order: row, transferred: posted, money: m, history: h });
  const cond = m.condition === "credit" ? s.t("credit", "Credit") : m.condition === "other" ? preview.paymentType || "—" : `${m.condition === "endorsement" ? s.t("endorsement", "Endorsement") : s.t("advance", "Advance")}${m.advancePercent ? ` ${m.advancePercent}%` : ""}`;
  const advanceDue = resolveAgreedDueDate(row, "advance"), restDue = resolveAgreedDueDate(row, m.condition === "credit" ? "credit" : "remaining");
  const stageLabel: Record<StageKey, string> = { transfer: s.t("st_transfer", "Transfer"), advance: s.t("advance", "Advance"), remaining: m.condition === "credit" ? s.t("st_remaining_credit", "Remaining (credit)") : s.t("remaining", "Remaining"), loading: s.t("st_loading", "Loading"), final: s.t("st_final", "Final"), expenses: s.t("st_expenses", "Expenses") };
  const place = billPlace(row, m, h?.loadings ?? []), placeText = h ? placeSentence(s.lang, place.place, { ...place, unit: localizeUom(s.lang, place.unit) }) : "";
  const atPayment = posted ? stages.find((x) => x.state === "here" && x.key !== "transfer") : undefined;
  const goods = bookingGoods(row), lines: any[] = Array.isArray(row?.form_data?.goodsEntries) ? row.form_data.goodsEntries : [], one = goods.length === 1;
  const saved = (k: string) => String(form[k] ?? "").trim(), where = (...v: unknown[]) => v.filter(real).join(", ");
  // Saved trusted translations (record_translations, sent with the bill as row.translations): a report reads A-to-Z in the
  // selected language (owner rule 31-Dec-2026); the written text is the fallback.
  const inLang = (field: string, value: string) => {
    const map = (row as any)?.translations?.[field];
    const t = s.lang !== "en" && map && typeof map === "object" ? String(map[s.lang] ?? "").trim() : "";
    return t || value;
  };
  const finalTexts = [saved("orderReportRemarks"), saved("remarks")].filter(Boolean);
  const account = (role: string, a: LedgerTransferPreview["debit"], c: AccountCard | null | undefined): TransferAccount => ({ role, name: a?.name, code: a?.code, rows: [
    [s.t("account_number", "Account no."), c?.number && c.number !== a?.code ? c.number : ""], [s.t("category", "Category"), c?.category], [s.t("company", "Company"), c?.company], [s.t("branch", "Branch"), where(c?.branch, c?.city)], [s.t("currency", "Currency"), c?.currency], [w("contact", "Contact"), where(c?.phone, c?.email)], [w("address", "Address"), c?.address],
  ] });
  const p = h?.posting ?? null;
  const view = transferView(w, {
    title: w("purchase_transfer", "Purchase Booking Transfer"), no: billNo, date: billDate, currency: preview.currency, finalCurrency, rate: `${preview.operator === "/" ? "÷" : "×"} ${preview.rate}`,
    billRows: [[w("manual_no", "Manual bill no."), [form.manualBillNumber, form.manual_bill_number, form.billNo].find((v) => real(v) && v !== billNo) as string], [s.t("contract_no", "Contract no."), form.purchaseContractNo || row.purchaseContractNo || row.purchase_contract_no], [w("country", "Country"), row.countryName || row.country_name || form.countryName], [w("branch", "Branch"), row.branchName || row.branch_name || form.branchName], [w("made_by", "Made by"), h?.createdBy],
      [s.t("serial_group", "Group"), h?.billSerials.superAdmin], [s.t("serial_country", "Country"), h?.billSerials.country], [s.t("serial_branch", "Branch"), h?.billSerials.branch]],
    debit: account(s.t("purchase_account", "Purchase account"), preview.debit, h?.accounts.debit), credit: account(w("seller_account", "Seller account"), preview.credit, h?.accounts.credit),
    total: m.total, totalFinal: base(m.total), debitFinal: preview.baseAmount, creditFinal: preview.baseAmount, condition: cond, advance: m.advancePercent ? { percent: m.advancePercent, amount: m.advanceAgreed, due: h?.lastAdvanceOn ? "" : advanceDue ? day(advanceDue) : "" } : null, paid: m.paid, remaining: m.remaining, restDue: restDue ? day(restDue) : null,
    goods: goods.map((g, i) => ({ name: g.name, detail: [inLang(`items.${i}.brand`, String(g.brand ?? "")), inLang(`items.${i}.size`, String(g.size ?? ""))].filter(real).join(", "), hs: String(lines[i]?.hsCode || lines[i]?.hs_code || ""), origin: g.origin, quantity: g.quantity, unit: localizeUom(s.lang, g.unit), gross: g.gross, net: g.net, price: real(lines[i]?.coursePrice) || real(lines[i]?.unitPrice) || real(lines[i]?.price) ? figure(Number(lines[i].coursePrice || lines[i].unitPrice || lines[i].price)) : "", amount: g.amount || (one ? preview.originalAmount : 0), final: one ? preview.baseAmount : base(g.amount) })),
    from: { place: where(form.loadingPort, form.loadingCountry), date: day(form.loadingDate || form.expectedLoadingDate) }, to: { place: where(form.receivedPort || form.receivingPort, form.receivingCountry || form.receivedCountry), date: day(form.receivingDate || form.receivedDate || form.arrivalDate) },
    loadings: (h?.loadings ?? []).map((l) => ({ no: l.no, container: l.container, date: day(l.on), quantity: l.quantity, net: l.net, received: l.received ? `${s.t("is_received", "Received")}${l.receivedOn ? `, ${day(l.receivedOn)}` : ""}` : s.t("is_waiting", "Waiting") })), loadedQty: place.loaded, where: placeText,
    payments: (h?.payments ?? []).map((x) => ({ date: day(x.on), kind: x.kind, serial: x.serial, debit: x.debitCode || x.debit, credit: x.creditCode || x.credit, amount: x.applied ?? x.amount, final: x.base })),
    reports: { loading: [inLang("loading_report", saved("loadingReport")), placeText].filter(Boolean).join("\n"), quantity: inLang("quantity_report", saved("quantityReport")), payment: inLang("payment_report", saved("paymentReport")), final: finalTexts.length === 1 ? inLang("remarks", finalTexts[0]) : finalTexts.join("\n") },
    extra: [{ key: "stages", title: s.t("where", "Where is this bill now?"), table: { cols: [["#"], [w("step", "Step")], [w("status", "Status")], [`${w("left", "Left")} (${preview.currency})`, 1]], rows: stages.map((x, i) => { const ok = x.state === "done" || x.state === "not_needed" || x.state === "recorded"; return [String(i + 1), [stageLabel[x.key]], { tag: ({ here: s.t("is_here", "Bill is here"), done: x.key === "loading" ? s.t("is_received", "Received") : x.key === "final" ? s.t("is_complete", "Complete") : s.t("is_paid", "Paid"), not_needed: s.t("is_not_needed", "Not needed"), in_progress: `${x.count ?? 0} ${s.t("loadings", "loadings")}`, recorded: `${x.count ?? 0} ${s.t("expense_bills", "expense bills")}`, waiting: s.t("is_waiting", "Waiting") } as const)[x.state], c: x.state === "here" ? "x" as const : ok ? "g" as const : "y" as const }, x.state === "here" && x.key !== "transfer" ? money(x.key === "advance" ? Math.max(0, m.advanceAgreed - Math.min(m.paid, m.advanceAgreed)) : m.remaining) : ""]; }) } }],
    posted: posted ? { mark: unsure ? s.t("posted_unverified", "Posted, but the entry needs checking") : s.t("transferred", "Transferred"), unsure, at: dayTime(p?.postedAt ?? null), by: p?.postedBy ?? "", drNo: p?.branchSerial ?? p?.countrySerial ?? p?.superAdminSerial ?? "", crNo: p?.branchSerial ?? p?.countrySerial ?? p?.superAdminSerial ?? "" } : null,
  });
  const wait = w("after_transfer", "After transfer");
  // A short note on the side: which account gets DR and which gets CR, and how much (owner, 31-Dec-2026).
  const drAmount = `${money(preview.baseAmount)} ${finalCurrency}`.trim();
  const drName = preview.debit?.name || preview.debit?.code || "—", crName = preview.credit?.name || preview.credit?.code || "—";
  const side: RecordSide = { title: w("business_roznamcha", "Business Roznamcha"), say: `${posted ? w("side_done", "Transferred. The entry is in Business Roznamcha.") : w("side_wait", "Check the bill, then press Transfer.")} ${posted ? w("side_dr_cr_done", "Written:") : w("side_dr_cr", "Transfer writes:")} DR ${drName} ${drAmount} · CR ${crName} ${drAmount}`,
    rows: [[`DR · ${drName}`, drAmount], [`CR · ${crName}`, drAmount], [s.t("serial_group", "Group"), posted ? p?.superAdminSerial : wait], [s.t("serial_country", "Country"), posted ? p?.countrySerial : wait], [s.t("serial_branch", "Branch"), posted ? p?.branchSerial : wait], [s.t("transferred_on", "Transferred on"), posted ? dayTime(p?.postedAt ?? null) : wait], [s.t("transferred_by", "Transferred by"), posted ? p?.postedBy : wait]],
    steps: [
      [w("chk_details", "Booking details completed"), Boolean(billNo)],
      [w("chk_dr", "Purchase account (DR) matched"), Boolean(preview.debit?.code || preview.debit?.name)],
      [w("chk_cr", "Seller account (CR) matched"), Boolean(preview.credit?.code || preview.credit?.name)],
      [w("chk_goods", "Goods and amount checked"), goods.length > 0 && preview.baseAmount > 0],
      ...(contractGate.documents.length > 0 ? [[w("chk_contract", "Original contract downloaded"), posted || !contractGate.required] as const] : []),
      [posted ? w("chk_posted", "Posted to Business Roznamcha") : w("chk_ready", "Ready to transfer"), posted || (canGo && !contractGate.required)],
    ],
    entries: [{ tag: "DR", name: drName, code: preview.debit?.code, amount: drAmount }, { tag: "CR", name: crName, code: preview.credit?.code, amount: drAmount }],
    total: { label: w("total_value", "Total transfer amount"), value: drAmount, under: preview.currency && preview.currency !== finalCurrency ? `${money(preview.originalAmount)} ${preview.currency} · ${preview.operator === "/" ? "÷" : "×"} ${preview.rate}` : undefined },
    log: !h ? [[s.t("history_failed", "The history could not be read."), ""]] : [[s.t("ev_saved", "Booking saved"), [h.createdBy, day(h.createdAt)].filter(Boolean).join(", ")], ...(posted ? [[s.t("ev_posted", "Transferred to ledger"), [p?.postedBy, dayTime(p?.postedAt ?? null)].filter(Boolean).join(", ")] as const, [h.editedAfterTransfer ? s.t("ev_edited", "Edited after transfer") : s.t("ev_not_edited", "Not edited after transfer"), ""] as const] : [[s.t("ev_waiting", "Waiting for transfer"), s.t("ev_waiting_note", "Nothing is posted to the ledger yet")] as const])] };

  return (
    <TransferWindow {...shell} viewing={props.viewing} onEdit={props.onEdit} bill={{ kind: "purchase_booking", id: orderId, stamp: posted }} view={view} side={side} onPrint={print}
      action={<>
        {atPayment && order && <button type="button" className="fk pr" data-testid="transfer-open-payment" onClick={() => onOpenPayment(order)}>{s.t("open_payment", "Open its payment page")}</button>}
        {posted ? <span role="status" data-testid="transfer-done" className={`fk ${unsure ? "" : "dn"}`} style={{ display: "inline-flex", alignItems: "center" }}>{unsure ? s.t("posted_unverified", "Posted, but the entry needs checking") : `${s.t("transferred", "Transferred")} ✓`}</span>
          : <>
            {contractGate.documents.length > 0 && <button type="button" className={`fk ${contractGate.required ? "pr" : ""}`} data-testid="transfer-download-contract" onClick={contractGate.download}>{s.tGlobal("pbrep.download_original_contract", "Download Original Contract")}</button>}
            <button type="button" className="fk go" data-testid="transfer-confirm" title={contractGate.required ? s.tGlobal("pbrep.download_contract_before_transfer", "Download the original contract first. Transfer & Post opens after the download.") : undefined} onClick={() => void confirm()} disabled={!canGo || posting || contractGate.required}>{posting ? s.t("posting", "Posting…") : w("transfer", "Transfer")}</button>
          </>}
      </>}
      notice={(error || (!posted && preview.blockers.length > 0)) ? <div className="sc">{error && <p role="alert" className="wrong">{error}</p>}{!posted && preview.blockers.length > 0 && <ul data-testid="transfer-blockers" className="wrong">{preview.blockers.map((b) => { const k = BLOCKER_KEYS.find(([part]) => b.includes(part)); return <li key={b}>{k ? s.t(k[1], b) : b}</li>; })}</ul>}</div> : null}>
      {(billHref || ledgerHref) && <div className="sc links">{billHref && <a className="lnk" data-testid="transfer-open-bill" href={billHref}>{s.t("open_bill", "Open bill")}</a>}{ledgerHref && <a className="lnk" data-testid="transfer-open-ledger" href={ledgerHref}>{s.t("open_ledger", "Open ledger")}</a>}<a className="lnk" data-testid="transfer-template" href="/dashboard/office-studio/templates">{s.t("invoice_template", "Invoice template")}</a></div>}
    </TransferWindow>
  );
}
