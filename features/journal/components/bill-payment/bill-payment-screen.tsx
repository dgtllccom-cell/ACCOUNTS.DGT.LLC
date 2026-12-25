"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, BarChart3, Download, Eye, MoreVertical, Pencil, Plus, Printer, Settings2, ShoppingCart, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { advanceOf, divideTotalOf, statusOf, transferNoOf, typedRate, type BillAccount, type BillPaymentBill, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
import { entryColumnLabel, visibleEntryColumns, ENTRY_COLUMNS, type BillPrintInput, type EntryColumn, type EntryView } from "@/lib/reports/bill-payment-prints";
import { BillPaymentPrintViewer, type PrintTab } from "./bill-payment-print-viewer";
import type { PaymentEntryDetails } from "@/lib/payments/entry-details";
import { PaymentWindow } from "./payment-window";

type Say = (key: string, fallback: string) => string;
export const money2 = (value: number) => Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (value: number) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const shownRate = (factor: number, operator: "mul" | "div") => `${operator === "div" ? "÷" : "×"} ${typedRate(factor, operator).toLocaleString("en-US", { maximumFractionDigits: 6 })}`;
const day = (value: string) => (/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join("/") : value || "—");

export const kindText = (say: Say, side: string, kind: string) =>
  side === "sales"
    ? kind === "advance" ? say("kind_advance_s", "Advance receipt") : kind === "credit" ? say("kind_credit_s", "Credit receipt") : say("kind_remaining_s", "Remaining receipt")
    : kind === "advance" ? say("kind_advance", "Advance payment") : kind === "credit" ? say("kind_credit", "Credit payment") : say("kind_remaining", "Remaining payment");
export const bookText = (say: Say, category: string | null) =>
  category === "bank" ? say("book_bank", "Bank Roznamcha") : category === "cash" ? say("book_cash", "Cash Roznamcha")
    : category === "exchange" ? say("book_exchange", "Exchange Roznamcha") : category === "business" ? say("book_business", "Business Roznamcha") : say("book_general", "Roznamcha");
export const transferText = (say: Say, type?: string) =>
  type === "mobile" ? say("by_mobile", "From mobile") : type === "cheque" ? say("by_cheque", "Cheque") : type === "bank" ? say("by_bank", "From bank") : (type ?? "");
export const idText = (say: Say, type?: string) =>
  type === "passport" ? say("id_passport", "Passport") : type === "emirates_id" ? say("id_emirates", "Emirates ID") : type === "national_id" ? say("id_national", "National ID card") : "";

/** The short line in the Details column. */
export function detailLine(say: Say, row: Pick<BillPaymentRow, "entry" | "narration">) {
  const e = row.entry;
  if (!e) return row.narration;
  const bits = e.category === "bank" ? [e.bankName, transferText(say, e.transferType), e.number]
    : e.category === "cash" ? [say("received_by", "Received by") + " " + (e.receiverName || ""), e.receiverMobile]
      : e.category === "exchange" ? [`${e.senderName || ""} → ${e.receiverName || ""}`, e.through, e.number]
        : [e.customerName, e.number];
  return [...bits, e.remarks].filter(Boolean).join(", ");
}

export function Tag({ side }: { side: "DR" | "CR" }) {
  return <span className={cn("inline-block rounded-md px-2 py-0.5 text-[11px] font-extrabold", side === "DR" ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200")}>{side}</span>;
}

function Line({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <dt className="shrink-0 text-slate-600 dark:text-slate-400">{label}</dt>
      <dd className={cn("min-w-0 break-words text-end font-bold text-slate-900 dark:text-slate-100", className)}><bdi>{children || "—"}</bdi></dd>
    </div>
  );
}

function Card({ tone, icon, title, top, subtitle, chip, bottom }: { tone: "blue" | "orange" | "green"; icon: React.ReactNode; title: string; top: React.ReactNode; subtitle: string; chip?: React.ReactNode; bottom: React.ReactNode }) {
  const c = {
    blue: ["bg-blue-900", "bg-blue-50 dark:bg-blue-950/40", "text-blue-900 dark:text-blue-300"],
    orange: ["bg-orange-800", "bg-orange-50 dark:bg-orange-950/40", "text-orange-800 dark:text-orange-300"],
    green: ["bg-emerald-700", "bg-emerald-50 dark:bg-emerald-950/40", "text-emerald-800 dark:text-emerald-300"],
  }[tone];
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      <h3 className={cn("flex items-center gap-2.5 px-4 py-2.5 text-[15px] font-bold text-white", c[0])}>{icon}{title}</h3>
      <dl className="flex-1 space-y-1.5 px-4 py-3">{top}</dl>
      <dl className={cn("space-y-1.5 border-t border-slate-200 px-4 py-3 dark:border-slate-700", c[1])}>
        <div className={cn("flex items-center justify-between gap-2 text-[13px] font-bold", c[2])}><span>{subtitle}</span>{chip}</div>
        {bottom}
      </dl>
    </section>
  );
}

const TH = "whitespace-nowrap px-3 py-2.5 text-[12px] font-bold text-slate-800 dark:text-slate-200";
const TD = "px-3 py-2.5 text-[13px] text-slate-900 dark:text-slate-100 align-top";
const NUM = "whitespace-nowrap text-end tabular-nums";

function AccountCell({ side, account }: { side: "DR" | "CR"; account: BillAccount }) {
  return (
    <div className="min-w-[120px]">
      <div className="flex items-center gap-1.5 whitespace-nowrap font-bold"><Tag side={side} /><bdi>{account.no || "—"}</bdi></div>
      <div className="text-[12px] text-slate-600 dark:text-slate-400"><bdi>{account.name}</bdi></div>
    </div>
  );
}

function RowMenu({ label, items }: { label: string; items: Array<{ key: string; label: string; icon: React.ReactNode; tone?: string; run: () => void }> }) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box || box.bottom < 0 || box.top > window.innerHeight) return null;
    return { top: Math.min(box.bottom + 4, window.innerHeight - 48 * items.length - 16), left: Math.max(8, Math.min(box.right - 176, window.innerWidth - 184)) };
  };
  const open = Boolean(at);
  useEffect(() => {
    if (!open) return;
    const close = () => setAt(null);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const follow = () => setAt(place()); // the menu moves with its button and closes when the button leaves the screen
    document.addEventListener("click", close); document.addEventListener("keydown", key); window.addEventListener("scroll", follow, true);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", key); window.removeEventListener("scroll", follow, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(at)} data-testid="bpe-row-menu"
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-400 bg-white text-slate-900 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
        onClick={(event) => {
          event.stopPropagation();
          setAt(at ? null : place());
        }}>
        <MoreVertical className="h-5 w-5" />
      </button>
      {at && createPortal(
        <div role="menu" style={{ position: "fixed", top: at.top, left: at.left, zIndex: 10000 }} className="w-44 rounded-xl border border-slate-300 bg-white p-1.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          {items.map((item) => (
            <button key={item.key} type="button" role="menuitem" data-testid={`bpe-menu-${item.key}`} onClick={() => { setAt(null); item.run(); }}
              className={cn("flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-sm font-bold hover:bg-slate-100 dark:hover:bg-slate-800", item.tone || "text-slate-900 dark:text-white")}>
              {item.icon}{item.label}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}

/** Every saved detail of one entry, with its files. */
export function PaymentEntryView({ lang, bill, row, onClose, onEdit, onPrint }: { lang: string; bill: BillPaymentBill; row: BillPaymentRow; onClose: () => void; onEdit?: () => void; onPrint?: () => void }) {
  const s = useErpScreen("bpe", lang);
  const e: Partial<PaymentEntryDetails> = row.entry ?? {};
  const lines: Array<[string, string | undefined]> = [
    [s.t("f_bank", "Bank name"), e.bankName], [s.t("f_transfer", "Transfer type"), transferText(s.t, e.transferType)], [s.t("f_pay_date", "Payment date"), e.paymentDate],
    [s.t("f_sender", "Sender name"), e.senderName], [s.t("f_sender_mobile", "Sender mobile"), e.senderMobile], [s.t("f_through", "Through"), e.through],
    [s.t("f_number", "Number"), e.number],
    [s.t("f_receiver", "Receiver name"), e.receiverName], [s.t("f_receiver_mobile", "Receiver mobile"), e.receiverMobile],
    [s.t("f_id_type", "ID type"), idText(s.t, e.idType)], [s.t("f_id_number", "ID number"), e.idNumber], [s.t("f_package", "Package details"), e.packageDetails],
    [s.t("f_customer", "Customer name"), e.customerName], [s.t("f_customer_mobile", "Customer mobile"), e.customerMobile],
    [s.t("f_reference", "Reference no."), e.reference], [s.t("s_remarks", "Remarks"), e.remarks || (row.entry ? "" : row.narration)],
  ];
  const button = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white";
  return (
    <PaymentWindow narrow dir={s.dir} title={bookText(s.t, row.category)} subtitle={[row.serial, day(row.date)].filter(Boolean).join(" · ")} closeLabel={s.t("close", "Close")} onClose={onClose}
      footer={<>{onEdit && <button type="button" className={button} onClick={onEdit}><Pencil className="h-4 w-4" />{s.t("edit", "Edit")}</button>}
        {onPrint && <button type="button" className={button} onClick={onPrint}><Printer className="h-4 w-4" />{s.t("print", "Print")}</button>}</>}>
      <div className="space-y-4" data-testid="bpe-view">
        <div className="grid gap-3 sm:grid-cols-2">
          <AccountCell side="DR" account={row.dr} /><AccountCell side="CR" account={row.cr} />
        </div>
        <dl className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <Line label={`${s.t("amount", "Amount")} (${bill.billCurrency})`}>{money2(row.amount)}</Line>
          {bill.billCurrency !== bill.finalCurrency && <Line label={s.t("rate", "Exchange rate")}>{shownRate(row.factor, bill.operator)}</Line>}
          {bill.billCurrency !== bill.finalCurrency && <Line label={`${s.t("final", "Final")} (${bill.finalCurrency})`}>{money2(row.final)}</Line>}
          <Line label={`${s.t("balance", "Balance")} (${bill.billCurrency})`}>{money2(row.balance)}</Line>
          <Line label={s.t("user", "User")}>{row.user}</Line>
          <Line label={s.t("roz_serial", "Roznamcha serial")}>{row.rozSerial}</Line>
        </dl>
        <dl className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          {lines.filter(([, value]) => value).map(([label, value]) => <Line key={label} label={label}>{value}</Line>)}
          {!lines.some(([, value]) => value) && <p className="text-sm text-slate-600 dark:text-slate-400">{s.t("no_details", "No more details were saved with this entry.")}</p>}
        </dl>
        {row.entry?.files?.map((file) => (
          <a key={file.slot} className={button} href={`/api/erp/payment-entries/${row.id}/file?slot=${file.slot}`} download={file.name}>
            <Download className="h-4 w-4" />{file.slot === "id" ? s.t("id_picture", "ID picture") : s.t("slip", "Slip")}: <bdi>{file.name}</bdi>
          </a>
        ))}
      </div>
    </PaymentWindow>
  );
}

type ViewerRole = "super" | "country" | "branch";

/** Short Roznamcha name of an entry (the type only; the bank name goes below it). */
export const rozTypeText = (say: Say, category: string | null) =>
  category === "bank" ? say("rz_bank", "Bank") : category === "cash" ? say("rz_cash", "Cash") : category === "exchange" ? say("rz_exchange", "Exchange")
    : category === "business" ? say("rz_business", "Business") : say("roznamcha", "Roznamcha");

/** The Details column: "Bill <no> · bank name · transfer type number · remarks". */
export function detailsText(say: Say, billNo: string, row: Pick<BillPaymentRow, "entry" | "narration">) {
  const e = row.entry;
  const bits = !e ? [row.narration]
    : e.category === "bank" ? [e.bankName, [transferText(say, e.transferType), e.number].filter(Boolean).join(" "), e.remarks]
      : e.category === "cash" ? [[say("received_by", "Received by"), e.receiverName].filter(Boolean).join(" "), e.receiverMobile, e.remarks]
        : e.category === "exchange" ? [`${e.senderName || ""} → ${e.receiverName || ""}`, e.through, e.number, e.remarks]
          : [e.customerName, e.number, e.remarks];
  return [`${say("bill_cap", "Bill")} ${billNo}`, ...bits].filter((x) => x && String(x).trim()).join(" · ");
}

const COLS_KEY = "bpe.entry-cols.v1";

function ColumnsChooser({ say, options, hidden, onChange }: { say: Say; options: Array<{ key: EntryColumn; label: string }>; hidden: EntryColumn[]; onChange: (next: EntryColumn[]) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={wrap} className="relative">
      <button type="button" data-testid="bpe-columns" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white"><Settings2 className="h-4 w-4" />{say("columns", "Columns")}</button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-1 w-60 rounded-xl border border-slate-300 bg-white p-2.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900" data-testid="bpe-columns-menu">
          <b className="mb-1 block text-sm text-slate-900 dark:text-white">{say("show_columns", "Show columns")}</b>
          {options.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-2 py-1 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <input type="checkbox" className="h-4 w-4" checked={!hidden.includes(o.key)} onChange={(ev) => onChange(ev.target.checked ? hidden.filter((k) => k !== o.key) : [...hidden, o.key])} />{o.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function BillPaymentScreen({ lang, bill, rows, loading, notice, canAdd, onBack, onPrintBill, onNew, onEdit, viewerRole }: {
  lang: string; bill: BillPaymentBill; rows: BillPaymentRow[]; loading?: boolean; notice?: React.ReactNode; canAdd: boolean;
  /** onPrintBill opens the bill's own order print (Purchase order / Sales order) */
  onBack: () => void; onPrintBill: () => void; onNew: () => void;
  onEdit: (row: BillPaymentRow) => void;
  /** @deprecated the entry voucher is now printed from this screen's own print viewer (⋮ → Print entry) */
  onPrintEntry?: (row: BillPaymentRow) => void;
  /** who is looking: decides the Branch column (Super Admin = short branch with hover, Country Admin = branch name, Branch = none) */
  viewerRole?: ViewerRole;
}) {
  const s = useErpScreen("bpe", lang);
  const scope = useErpScope();
  const role: ViewerRole = viewerRole ?? (scope.isSuperAdmin || scope.mode === "super_admin" ? "super" : scope.mode === "country" ? "country" : scope.mode === "unknown" ? "country" : "branch");
  const showBranch = role !== "branch";
  const [viewing, setViewing] = useState<BillPaymentRow | null>(null);
  const [printing, setPrinting] = useState<{ tab: PrintTab; index: number } | null>(null);
  const [hidden, setHidden] = useState<EntryColumn[]>([]);
  useEffect(() => {
    try { const saved = JSON.parse(window.localStorage.getItem(COLS_KEY) || "[]"); if (Array.isArray(saved)) setHidden(ENTRY_COLUMNS.filter((k) => saved.includes(k))); } catch { /* keep all columns */ }
  }, []);
  const changeHidden = (next: EntryColumn[]) => { setHidden(next); try { window.localStorage.setItem(COLS_KEY, JSON.stringify(next)); } catch { /* the choice lasts for this window */ } };
  const status = statusOf(bill);
  const adv = advanceOf(bill);
  const sales = bill.side === "sales";
  const twoCurrencies = bill.billCurrency !== bill.finalCurrency;
  const rateText = shownRate(bill.factor, bill.operator);
  const cur = (value: number, code: string) => `${money2(value)} ${code}`;
  const account = (a: BillAccount) => (
    <>
      <Line label={s.t("account_no", "Account no.")}>{a.no}</Line>
      <Line label={s.t("account_name", "Account name")}>{a.name}</Line>
      <Line label={s.t("company", "Company")}>{a.company}</Line>
      <Line label={s.t("currency", "Currency")}>{a.currency || bill.billCurrency}</Line>
    </>
  );
  const statusText = status.state === "paid" ? s.t("st_paid", "Fully paid") : status.state === "unpaid" ? s.t("st_unpaid", "Not paid yet") : `${s.t("st_partly", "Partly paid")}, ${status.percent}%`;
  const totalLabel = sales ? s.t("total_sale", "Total sale") : s.t("total_purchase", "Total purchase");
  const paidLabel = adv ? (sales ? s.t("advance_received", "Advance received") : s.t("advance_paid", "Advance paid")) : s.t("paid", "Paid");
  const finalPaidLabel = sales ? s.t("final_received", "Final amount received") : s.t("final_paid", "Final amount paid");
  const balanceLabel = sales ? s.t("sale_balance", "Sale balance") : s.t("purchase_balance", "Purchase balance");
  const branchName = (row?: BillPaymentRow) => row?.branch || bill.branch;
  const branchTip = (row?: BillPaymentRow) => [bill.country, branchName(row)].filter((x) => x && x !== "—").join(" › ");

  const views: EntryView[] = rows.map((row, index) => ({
    id: row.id, no: index + 1, date: day(row.date), serial: row.serial || "—", userCode: row.userCode || "—", userName: row.user || "—",
    branch: role === "super" ? (bill.branchCode && !row.branch ? bill.branchCode : branchName(row)) : branchName(row), branchTip: branchTip(row),
    drNo: row.dr.no || "—", drName: row.dr.name, crNo: row.cr.no || "—", crName: row.cr.name,
    rozType: rozTypeText(s.t, row.category), rozSub: row.category === "bank" ? row.entry?.bankName || "" : "",
    transferNo: transferNoOf(row), transferType: row.entry?.transferType ? transferText(s.t, row.entry.transferType) : "",
    rozNo: row.rozSerial || "—", details: detailsText(s.t, bill.billNo, row),
    amount: row.amount, rate: shownRate(row.factor, bill.operator), final: row.final, balance: row.balance,
  }));
  const cols = visibleEntryColumns(bill, showBranch, hidden);
  const firstNum = cols.findIndex((k) => k === "amount" || k === "rate" || k === "final" || k === "balance");
  const total = rows.reduce((sum, row) => ({ amount: sum.amount + row.amount, final: sum.final + row.final }), { amount: 0, final: 0 });

  const cards: BillPrintInput["cards"] = {
    branchTitle: s.t("card_branch", "Branch and user"),
    branch: [[s.t("country", "Country"), bill.country], [s.t("branch", "Branch"), bill.branch], [s.t("user", "User"), bill.user], [s.t("entry_date", "Entry date"), day(bill.date)],
      [s.t("goods", "Goods"), `${plain(bill.quantity)} ${bill.unit} · ${plain(bill.net)} kg`.trim()]],
    billTitle: `${s.t("card_purchase", "Purchase account (DR)")} · ${s.t("bill_amount", "Bill amount")}`,
    bill: [[s.t("s_account_short", "Account"), [bill.purchaseAccount.no, bill.purchaseAccount.name].filter(Boolean).join(" · ")], [totalLabel, cur(bill.total, bill.billCurrency), "o"],
      ...(adv ? [[`${s.t("advance_amount", "Advance amount")} (${adv.percent}%)`, cur(adv.amount, bill.billCurrency), "b"] as [string, string, string]] : []),
      ...(twoCurrencies ? [[s.t("final_amount", "Final amount"), cur(bill.totalFinal, bill.finalCurrency)] as [string, string]] : []),
      ...(adv && twoCurrencies ? [[`${s.t("advance_final", "Advance final amount")} · ${s.t("rate_short", "Rate")} ${rateText}`, cur(adv.final, bill.finalCurrency), "b"] as [string, string, string]] : [])],
    payTitle: `${s.t("card_sales", "Sales account (CR)")} · ${s.t("pay_balance", "Payment and balance")}`,
    pay: [[s.t("s_account_short", "Account"), [bill.salesAccount.no, bill.salesAccount.name].filter(Boolean).join(" · ")], [paidLabel, cur(bill.paid, bill.billCurrency), "g"],
      ...(twoCurrencies ? [[finalPaidLabel, cur(bill.paidFinal, bill.finalCurrency), "g"] as [string, string, string]] : []),
      [balanceLabel, cur(bill.balance, bill.billCurrency), "r"], ...(twoCurrencies ? [[s.t("final_balance", "Final balance"), cur(bill.balanceFinal, bill.finalCurrency), "r"] as [string, string, string]] : [])],
  };

  const outline = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white";
  const divideHead = bill.goods.find((g) => g.divideType)?.divideType || s.t("divide", "Divide");
  const priceHead = bill.goods.find((g) => g.priceType)?.priceType || s.t("price", "Price");
  const sub = (text: string) => <small className="block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">{text}</small>;
  const headSub = (text: string) => <small className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">{text}</small>;
  const cell = (row: BillPaymentRow, v: EntryView, key: EntryColumn) => {
    switch (key) {
      case "date": return <td key={key} className={cn(TD, "whitespace-nowrap")}><b><bdi>{v.date}</bdi></b>{sub(v.serial)}</td>;
      case "user": return <td key={key} className={cn(TD, "whitespace-nowrap")}><b><bdi>{v.userCode}</bdi></b>{sub(v.userName)}</td>;
      case "branch": return <td key={key} className={cn(TD, "whitespace-nowrap")}>{role === "super"
        ? <b title={v.branchTip} className="cursor-help border-b border-dotted border-slate-500"><bdi>{v.branch}</bdi></b> : <b><bdi>{v.branch}</bdi></b>}</td>;
      case "dr": return <td key={key} className={cn(TD, "min-w-[140px]")}><b className="whitespace-nowrap"><bdi>{v.drNo}</bdi></b>{sub(v.drName)}</td>;
      case "cr": return <td key={key} className={cn(TD, "min-w-[140px]")}><b className="whitespace-nowrap"><bdi>{v.crNo}</bdi></b>{sub(v.crName)}</td>;
      case "roz": return <td key={key} className={cn(TD, "whitespace-nowrap")}><b>{v.rozType}</b>{v.rozSub && sub(v.rozSub)}</td>;
      case "transfer": return <td key={key} className={cn(TD, "whitespace-nowrap")}>{v.transferNo ? <b><bdi dir="ltr">{v.transferNo}</bdi></b> : "—"}</td>;
      case "rozno": return <td key={key} className={cn(TD, "whitespace-nowrap")}><b><bdi>{v.rozNo}</bdi></b></td>;
      case "details": return <td key={key} className={cn(TD, "min-w-[240px] max-w-[330px] whitespace-normal break-words")}><bdi>{v.details || "—"}</bdi></td>;
      case "amount": return <td key={key} className={cn(TD, NUM, "font-bold")}>{money2(row.amount)}</td>;
      case "rate": return <td key={key} className={cn(TD, NUM)}><bdi dir="ltr">{v.rate}</bdi></td>;
      case "final": return <td key={key} className={cn(TD, NUM, "font-extrabold text-emerald-700 dark:text-emerald-300")}>{money2(row.final)}</td>;
      case "balance": return <td key={key} className={cn(TD, NUM, "font-extrabold text-red-700 dark:text-red-300")}>{money2(row.balance)}</td>;
    }
  };
  return (
    <div dir={s.dir} data-testid="bill-payment-screen" className="w-full space-y-4 bg-slate-100 p-3 sm:p-5 dark:bg-slate-950">
      <header className="flex flex-wrap items-center gap-3">
        <button type="button" data-testid="bpe-back" onClick={onBack} className={outline}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{s.t("back", "Back")}</button>
        <h1 className="min-w-0 flex-1 text-xl font-extrabold text-slate-900 dark:text-white">{kindText(s.t, bill.side, bill.kind)}: {s.t("bill", "bill")} <bdi dir="ltr">{bill.billNo}</bdi></h1>
        <button type="button" data-testid="bpe-print-bill" onClick={() => setPrinting({ tab: "statement", index: 0 })} className={outline}><Printer className="h-4 w-4" />{s.t("print_bill", "Print bill")}</button>
      </header>
      {notice}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card tone="blue" icon={<UserRound className="h-5 w-5" />} title={s.t("card_branch", "Branch and user")}
          top={<>
            <Line label={s.t("country", "Country")}>{bill.country}</Line><Line label={s.t("branch", "Branch")}>{bill.branch}</Line>
            <Line label={s.t("user", "User")}>{bill.user}</Line><Line label={s.t("role", "User role")}>{bill.role}</Line><Line label={s.t("entry_date", "Entry date")}>{day(bill.date)}</Line>
          </>}
          subtitle={s.t("goods_summary", "Goods summary")}
          bottom={<>
            <Line label={s.t("quantity_total", "Total quantity")}>{`${plain(bill.quantity)} ${bill.unit}`.trim()}</Line>
            <Line label={s.t("gross", "Gross weight")}>{`${plain(bill.gross)} kg`}</Line><Line label={s.t("net", "Net weight")}>{`${plain(bill.net)} kg`}</Line>
          </>} />
        <Card tone="orange" icon={<ShoppingCart className="h-5 w-5" />} title={s.t("card_purchase", "Purchase account (DR)")}
          top={<>{account(bill.purchaseAccount)}<Line label={s.t("payment_type", "Payment type")}>{bill.paymentType}</Line></>}
          subtitle={s.t("bill_amount", "Bill amount")}
          chip={twoCurrencies ? <span data-testid="bpe-rate-chip" className="rounded-full border border-current bg-white px-2 py-px text-[11px] font-bold dark:bg-slate-900"><bdi dir="ltr">{s.t("rate_short", "Rate")} {rateText}</bdi></span> : null}
          bottom={<>
            <Line label={totalLabel} className="text-base text-orange-800 dark:text-orange-300">{cur(bill.total, bill.billCurrency)}</Line>
            {adv && <Line label={`${s.t("advance_amount", "Advance amount")} (${adv.percent}%)`} className="text-blue-700 dark:text-blue-300">{cur(adv.amount, bill.billCurrency)}</Line>}
            {twoCurrencies && <Line label={s.t("final_amount", "Final amount")} className="text-base">{cur(bill.totalFinal, bill.finalCurrency)}</Line>}
            {adv && twoCurrencies && <Line label={s.t("advance_final", "Advance final amount")} className="text-blue-700 dark:text-blue-300">{cur(adv.final, bill.finalCurrency)}</Line>}
          </>} />
        <Card tone="green" icon={<BarChart3 className="h-5 w-5" />} title={s.t("card_sales", "Sales account (CR)")}
          top={<>{account(bill.salesAccount)}<Line label={s.t("status", "Status")}>{statusText}</Line></>}
          subtitle={s.t("pay_balance", "Payment and balance")}
          bottom={<>
            <Line label={paidLabel} className="text-base text-emerald-700 dark:text-emerald-300">{cur(bill.paid, bill.billCurrency)}</Line>
            {twoCurrencies && <Line label={finalPaidLabel} className="text-emerald-700 dark:text-emerald-300">{cur(bill.paidFinal, bill.finalCurrency)}</Line>}
            <Line label={balanceLabel} className="text-base text-red-700 dark:text-red-300">{cur(bill.balance, bill.billCurrency)}</Line>
            {twoCurrencies && <Line label={s.t("final_balance", "Final balance")} className="text-red-700 dark:text-red-300">{cur(bill.balanceFinal, bill.finalCurrency)}</Line>}
          </>} />
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
        <h2 className="px-4 py-3 text-[17px] font-extrabold text-blue-900 dark:text-blue-200">{s.t("goods", "Goods")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" data-testid="bpe-goods">
            <thead className="bg-blue-100/60 dark:bg-slate-800"><tr className="align-bottom">
              {["#", s.t("goods_name", "Goods name"), s.t("size", "Size"), s.t("brand", "Brand"), s.t("hs_code", "HS code"), s.t("origin", "Origin")].map((h) => <th key={h} className={cn(TH, "text-start")}>{h}</th>)}
              <th className={cn(TH, "text-end")}>{s.t("quantity", "Quantity")}{headSub(s.t("qty_sub", "No. · Packing"))}</th>
              <th className={cn(TH, "text-end")}>{s.t("gross", "Gross weight")}{headSub(s.t("net", "Net weight"))}</th>
              <th className={cn(TH, "text-end")}><bdi>{divideHead}</bdi>{headSub(s.t("divide_total", "Divide total"))}</th>
              <th className={cn(TH, "text-end")}><bdi>{priceHead}</bdi>{headSub(s.t("price", "Price"))}</th>
              <th className={cn(TH, "text-end")}>{s.t("amount", "Amount")} ({bill.billCurrency}){twoCurrencies && headSub(`${s.t("final", "Final")} (${bill.finalCurrency})`)}</th>
            </tr></thead>
            <tbody>
              {bill.goods.map((g, index) => (
                <tr key={index} className="border-t border-slate-200 dark:border-slate-700">
                  <td className={TD}>{index + 1}</td><td className={cn(TD, "min-w-[130px] font-extrabold")}><bdi>{g.name || "—"}</bdi></td>
                  <td className={TD}><bdi>{g.size || "—"}</bdi></td><td className={TD}><bdi>{g.brand || "—"}</bdi></td><td className={TD}><bdi>{g.hsCode || "—"}</bdi></td><td className={TD}><bdi>{g.origin || "—"}</bdi></td>
                  <td className={cn(TD, NUM)}><b>{plain(g.quantity)}</b> <bdi>{g.qtyName || ""}</bdi></td>
                  <td className={cn(TD, NUM)}>{plain(g.gross)} kg{sub(`${plain(g.net)} kg`)}</td>
                  <td className={cn(TD, NUM)}><b>{plain(divideTotalOf(g))}</b>{sub((g.divideType || "").replace(/^D\//i, "") || "—")}</td>
                  <td className={cn(TD, NUM)}><b>{g.price ? money2(g.price) : "—"}</b>{sub(g.priceType || g.per || "—")}</td>
                  <td className={cn(TD, NUM)}><b>{money2(g.amount)}</b>{twoCurrencies && <small className="block text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">{money2(g.final)} {bill.finalCurrency}</small>}</td>
                </tr>
              ))}
              {!bill.goods.length && <tr><td colSpan={11} className={cn(TD, "text-center text-slate-600")}>{s.t("no_goods", "No goods are saved on this bill.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <h2 className="flex-1 text-[17px] font-extrabold text-blue-900 dark:text-blue-200">{s.t("entries", "Payment entries")}</h2>
          <ColumnsChooser say={s.t} hidden={hidden} onChange={changeHidden}
            options={visibleEntryColumns(bill, showBranch, []).map((key) => ({ key, label: entryColumnLabel(s.t, bill, key).label }))} />
          <button type="button" data-testid="bpe-new" disabled={!canAdd} onClick={onNew}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-5 w-5" />{s.t("new_entry", "New payment entry")}</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse [&_td]:px-2 [&_th]:px-2" data-testid="bpe-entries">
            <thead className="bg-blue-100/60 dark:bg-slate-800"><tr className="align-bottom">
              <th className={cn(TH, "text-start")}>#</th>
              {cols.map((key) => { const h = entryColumnLabel(s.t, bill, key); return <th key={key} className={cn(TH, h.num ? "text-end" : "text-start")}>{h.label}{h.sub && headSub(h.sub)}</th>; })}
              <th className={cn(TH, "text-center")}>{s.t("action", "Action")}</th>
            </tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id} className="border-t border-slate-200 align-top dark:border-slate-700" data-testid="bpe-entry-row">
                  <td className={TD}>{index + 1}</td>
                  {cols.map((key) => cell(row, views[index], key))}
                  <td className={cn(TD, "text-center")}>
                    <RowMenu label={s.t("action", "Action")} items={[
                      { key: "view", label: s.t("view", "View"), icon: <Eye className="h-5 w-5" />, tone: "text-blue-700 dark:text-blue-300", run: () => setViewing(row) },
                      { key: "edit", label: s.t("edit", "Edit"), icon: <Pencil className="h-5 w-5" />, tone: "text-orange-800 dark:text-orange-300", run: () => onEdit(row) },
                      { key: "print", label: s.t("print_entry", "Print entry"), icon: <Printer className="h-5 w-5" />, run: () => setPrinting({ tab: "entry", index }) },
                    ]} />
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={cols.length + 2} className={cn(TD, "py-8 text-center text-slate-600 dark:text-slate-400")}>{loading ? s.t("loading", "Loading entries…") : s.t("empty", "No payment has been entered for this bill yet.")}</td></tr>}
            </tbody>
            {rows.length > 0 && <tfoot><tr className="border-t-2 border-slate-400 bg-slate-100 dark:bg-slate-800">
              <td colSpan={(firstNum < 0 ? cols.length : firstNum) + 1} className={cn(TD, "font-bold")}>{s.t("total_paid", "Total paid")}</td>
              {firstNum >= 0 && cols.slice(firstNum).map((key) => key === "amount" ? <td key={key} className={cn(TD, NUM, "font-bold")}>{money2(total.amount)}</td>
                : key === "final" ? <td key={key} className={cn(TD, NUM, "font-bold")}>{money2(total.final)}</td>
                  : key === "balance" ? <td key={key} className={cn(TD, NUM, "font-bold text-red-700 dark:text-red-300")}>{money2(bill.balance)}</td> : <td key={key} />)}
              <td />
            </tr></tfoot>}
          </table>
        </div>
      </section>
      {viewing && <PaymentEntryView lang={lang} bill={bill} row={viewing} onClose={() => setViewing(null)}
        onEdit={() => { const row = viewing; setViewing(null); onEdit(row); }}
        onPrint={() => { const index = rows.findIndex((r) => r.id === viewing.id); setViewing(null); setPrinting({ tab: "entry", index: Math.max(0, index) }); }} />}
      {printing && <BillPaymentPrintViewer lang={s.lang} dir={s.dir} say={s.t} bill={bill} entries={views} showBranch={showBranch} cards={cards}
        kindTitle={statementTitle(s.t, bill.side, bill.kind)} rateText={twoCurrencies ? rateText : ""} printedBy={scope.userName || bill.user}
        tab={printing.tab} entryIndex={printing.index} orderLabel={sales ? s.t("p_order_s", "Sales order") : s.t("p_order", "Purchase order")}
        onOrder={onPrintBill} onClose={() => setPrinting(null)} />}
    </div>
  );
}

export const statementTitle = (say: Say, side: string, kind: string) =>
  side === "sales"
    ? kind === "advance" ? say("st_advance_s", "Advance receipt statement") : kind === "credit" ? say("st_credit_s", "Credit receipt statement") : say("st_remaining_s", "Remaining receipt statement")
    : kind === "advance" ? say("st_advance", "Advance payment statement") : kind === "credit" ? say("st_credit", "Credit payment statement") : say("st_remaining", "Remaining payment statement");
