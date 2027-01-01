"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Eye, FileText, MessageCircle, MoreVertical, Pencil, Printer, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { advanceOf, divideTotalOf, statusOf, transferNoOf, typedRate, type BillAccount, type BillPaymentBill, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
import { entryColumnLabel, hiddenAtFirst, visibleEntryColumns, ENTRY_COLUMNS, type EntryColumn, type EntryView } from "@/lib/reports/bill-payment-prints";
import { BillPaymentPrintViewer, type PrintTab, type PrintStart } from "./bill-payment-print-viewer";
import type { PaymentEntryDetails } from "@/lib/payments/entry-details";
import { CurrencySign } from "@/lib/payments/currency-sign";
import { useAccountCompany, type AccountCompany } from "@/lib/payments/use-account-company";
import { PaymentWindow } from "./payment-window";
import { brandingName, fetchBranding, type Branding } from "@/lib/branding/client";
import { useJourneyText } from "@/components/design/journey-cells";
import { RecordWindow, type RecordCard, type RecordRow, type RecordView } from "@/components/design/record-view";

type Say = (key: string, fallback: string) => string;
export const money2 = (value: number) => Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (value: number) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const shownRate = (factor: number, operator: "mul" | "div") => `${operator === "div" ? "÷" : "×"} ${typedRate(factor, operator).toLocaleString("en-US", { maximumFractionDigits: 6 })}`;
const day = (value: string) => (/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join("/") : value || "—");

/** An address as people write it: a map link and its coordinates stay in the account, they do not belong in a small card. */
export const plainAddress = (address?: string | null) => String(address ?? "").split("|").map((x) => x.trim()).filter((x) => x && !/^https?:\/\//i.test(x) && !/^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/.test(x)).join(", ");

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

/** Width of each column of the payments list, in parts of the approved design; the columns that are shown share the whole width. */
const WIDTH: Record<EntryColumn, number> = { date: 11, user: 9, branch: 7, type: 7, dr: 15.5, cr: 15.5, roz: 7.5, transfer: 11, rozno: 9, details: 20, amount: 8.5, rate: 5.5, final: 8.5, balance: 8.5 };
const ACTION_WIDTH = 3.5;

const NUM = "whitespace-nowrap text-end tabular-nums";

function AccountCell({ side, account }: { side: "DR" | "CR"; account: BillAccount }) {
  return (
    <div className="min-w-[120px]">
      <div className="flex items-center gap-1.5 whitespace-nowrap font-bold"><Tag side={side} /><bdi>{account.no || "—"}</bdi></div>
      <div className="text-[12px] text-slate-600 dark:text-slate-400"><bdi>{account.name}</bdi></div>
    </div>
  );
}

function RowMenu({ label, items, testId = "bpe-row-menu", className }: { label: string; testId?: string; className?: string; items: Array<{ key: string; label: string; icon: React.ReactNode; tone?: string; run: () => void }> }) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box || box.bottom < 0 || box.top > window.innerHeight) return null;
    return { top: Math.min(box.bottom + 4, window.innerHeight - 48 * items.length - 16), left: Math.max(8, Math.min(box.right - 240, window.innerWidth - 248)) };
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
      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(at)} data-testid={testId}
        className={className ?? "inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-900 hover:bg-blue-50 sm:h-8 sm:w-8"}
        onClick={(event) => {
          event.stopPropagation();
          setAt(at ? null : place());
        }}>
        <MoreVertical className="h-5 w-5" />
      </button>
      {at && createPortal(
        <div role="menu" style={{ position: "fixed", top: at.top, left: at.left, zIndex: 10000 }} className="w-60 rounded-xl border border-slate-300 bg-white p-1.5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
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

/** "Purchase Booking", "Local Sales"… and "Advance", "Endorsement"…: the words of the menu the bill was opened from. */
export const moduleText = (say: Say, bill: Pick<BillPaymentBill, "module" | "side">) => {
  const key = bill.module ?? (bill.side === "sales" ? "sales_booking" : "purchase_booking");
  return key === "local_purchase" ? say("mod_local_purchase", "Local Purchase") : key === "local_sales" ? say("mod_local_sales", "Local Sales") : key === "sales_booking" ? say("mod_sales_booking", "Sales Booking") : say("mod_purchase_booking", "Purchase Booking");
};
export const stageText = (say: Say, bill: Pick<BillPaymentBill, "stage" | "kind">) => {
  const key = bill.stage ?? bill.kind;
  return key === "endorsement" ? say("stage_endorsement", "Endorsement") : key === "final" ? say("stage_final", "Final") : key === "credit" ? say("stage_credit", "Credit") : key === "remaining" ? say("stage_remaining", "Remaining") : say("stage_advance", "Advance");
};
const pageTitle = (say: Say, bill: BillPaymentBill) => `${moduleText(say, bill)}, ${bill.stage === "endorsement" ? say("kind_endorsement", "Endorsement payment") : kindText(say, bill.side, bill.kind)}`;

/** What the money was for and to whom, one point after the other (owner, 31-Dec-2026): "Advance payment 20%", "Cash paid to: …", "Mobile number: …". */
export function remarkParts(say: Say, bill: Pick<BillPaymentBill, "side" | "total">, row: Pick<BillPaymentRow, "entry" | "narration" | "kind" | "amount">): string[] {
  const e = row.entry, with_ = (label: string, value?: string) => (value && value.trim() ? `${label}: ${value.trim()}` : "");
  const share = row.kind === "advance" && bill.total > 0 ? ` ${Math.round((row.amount / bill.total) * 1000) / 10}%` : "";
  const what = `${kindText(say, bill.side, row.kind === "advance" || row.kind === "credit" ? row.kind : "remaining")}${share}`;
  const mobile = say("f_mobile", "Mobile number");
  const how = !e ? [row.narration]
    : e.category === "bank" ? [with_(say("rz_bank", "Bank"), e.bankName), with_(transferText(say, e.transferType) || say("n_bank", "Transfer number"), e.number)]
      : e.category === "cash" ? [with_(bill.side === "sales" ? say("cash_received_from", "Cash received from") : say("cash_paid_to", "Cash paid to"), e.receiverName), with_(mobile, e.receiverMobile)]
        : e.category === "exchange" ? [with_(say("f_sender", "Sender name"), e.senderName), with_(say("f_receiver", "Receiver name"), e.receiverName), with_(say("f_through", "Through"), e.through), with_(say("n_bank", "Transfer number"), e.number)]
          : [with_(say("f_invoice_name", "Invoice name"), e.customerName), with_(say("f_invoice_no", "Invoice number"), e.number)];
  return [what, ...how, e?.remarks ?? ""].map((x) => String(x || "").trim()).filter(Boolean);
}
/** 00000007 of AE-AEDU-00000007: the last group is the number people read out; the whole serial is on mouse hover. */
export const shortRoz = (serial: string) => serial.split("-").pop()?.trim() || serial;

/** "UAE Main" for "United Arab Emirates Main Branch"; the full name is on mouse hover. */
export const shortBranch = (name: string) => name.replace(/United Arab Emirates/i, "UAE").replace(/(\S)\s+Branch$/i, "$1").trim() || name;

const colsKey = (side: string) => `bpe.entry-cols.v2.${side}`;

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
        className="inline-flex h-[30px] items-center gap-2 rounded-lg border border-[#9fb0c8] bg-white px-3 text-xs font-medium text-[#24344f] hover:bg-slate-50"><Settings2 className="h-[15px] w-[15px]" />{say("columns", "Columns")}</button>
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

/** Remaining screen (owner design 26-Dec-2026): what the loading is and where it stands, shown in the four top cards. */
export interface RemainingLoadingInfo {
  loadingNo?: string; loadingDate?: string; entry?: [number, number]; bl?: string; vessel?: string;
  loadPlace?: string; receivePlace?: string; receiveDate?: string; dueDate?: string; stage?: string; received?: string;
  /** advance counted against this loading (bill currency) */
  advanceCounted?: number; billQuantity?: number;
}

export function BillPaymentScreen({ lang, bill, rows, loading, notice, canAdd, onBack, onPrintBill, onNew, onEdit, canEdit = true, viewerRole, loadingInfo, advanceRows }: {
  lang: string; bill: BillPaymentBill; rows: BillPaymentRow[]; loading?: boolean; notice?: React.ReactNode; canAdd: boolean;
  /** onPrintBill opens the bill's own order print (Purchase order / Sales order) */
  onBack: () => void; onPrintBill: () => void; onNew: () => void;
  onEdit: (row: BillPaymentRow) => void;
  /** false for a bill whose saved entries cannot be corrected here */
  canEdit?: boolean;
  /** @deprecated the entry voucher is now printed from this screen's own print viewer (⋮ → Print entry) */
  onPrintEntry?: (row: BillPaymentRow) => void;
  /** who is looking: decides the Branch column (Super Admin = short branch with hover, Country Admin = branch name, Branch = none) */
  viewerRole?: ViewerRole;
  /** Remaining only: the loading this payment belongs to (four cards) */
  loadingInfo?: RemainingLoadingInfo;
  /** Remaining only: the advance entries already made on the bill (shown as they were posted, never split by share) */
  advanceRows?: BillPaymentRow[];
}) {
  const s = useErpScreen("bpe", lang), w = (key: string, english: string) => s.tGlobal(`rv.${key}`, english);
  const journey = useJourneyText(lang);
  const scope = useErpScope();
  const role: ViewerRole = viewerRole ?? (scope.isSuperAdmin || scope.mode === "super_admin" ? "super" : scope.mode === "country" ? "country" : scope.mode === "unknown" ? "country" : "branch");
  const showBranch = role !== "branch";
  const [viewing, setViewing] = useState<BillPaymentRow | null>(null);
  const [printing, setPrinting] = useState<{ tab: PrintTab; index: number; start?: PrintStart } | null>(null);
  const [hidden, setHidden] = useState<EntryColumn[]>(() => hiddenAtFirst(bill.side));
  useEffect(() => {
    try { const saved = JSON.parse(window.localStorage.getItem(colsKey(bill.side)) || "null"); if (Array.isArray(saved)) setHidden(ENTRY_COLUMNS.filter((k) => saved.includes(k))); } catch { /* the first choice stays */ }
  }, [bill.side]);
  const changeHidden = (next: EntryColumn[]) => { setHidden(next); try { window.localStorage.setItem(colsKey(bill.side), JSON.stringify(next)); } catch { /* the choice lasts for this window */ } };
  const status = statusOf(bill);
  const adv = advanceOf(bill);
  const sales = bill.side === "sales";
  const twoCurrencies = bill.billCurrency !== bill.finalCurrency;
  const rateText = shownRate(bill.factor, bill.operator);
  // in a right-to-left sentence an amount stays one piece with its currency
  const cur = (value: number, code: string) => (s.dir === "rtl" ? `\u2066${money2(value)} ${code}\u2069` : `${money2(value)} ${code}`);
  const statusText = status.state === "paid" ? s.t("st_paid", "Fully paid") : status.state === "unpaid" ? s.t("st_unpaid", "Not paid yet") : `${s.t("st_partly", "Partly paid")}, ${status.percent}%`;
  const totalLabel = sales ? s.t("total_sale", "Total sale") : s.t("total_purchase", "Total purchase");
  const paidLabel = adv ? (sales ? s.t("advance_received", "Advance received") : s.t("advance_paid", "Advance paid")) : s.t("paid", "Paid");
  const finalPaidLabel = sales ? s.t("final_received", "Final amount received") : s.t("final_paid", "Final amount paid");
  const branchName = (row?: BillPaymentRow) => row?.branch || bill.branch;
  const branchTip = (row?: BillPaymentRow) => [bill.country, branchName(row)].filter((x) => x && x !== "—").join(" › ");

  const remainingView = bill.kind === "remaining";
  const isAdvanceKind = (row: BillPaymentRow) => row.kind !== "remaining" && row.kind !== "final";
  const advList = remainingView ? (advanceRows ?? rows.filter(isAdvanceKind)) : [];
  const viewOf = (row: BillPaymentRow, index: number): EntryView => ({
    id: row.id, no: index + 1, date: day(row.date), serial: row.serial || "—", userCode: row.userCode || "—", userName: row.user || "—",
    branch: role === "super" ? (bill.branchCode && !row.branch ? bill.branchCode : shortBranch(branchName(row))) : branchName(row), branchTip: branchTip(row),
    drNo: row.dr.no || "—", drName: row.dr.name, crNo: row.cr.no || "—", crName: row.cr.name,
    rozType: rozTypeText(s.t, row.category), rozSub: row.category === "bank" ? row.entry?.bankName || "" : "",
    transferNo: transferNoOf(row), transferType: row.entry?.transferType ? transferText(s.t, row.entry.transferType) : "",
    rozNo: row.rozSerial || "—", rozShort: row.rozSerial ? shortRoz(row.rozSerial) : "—", manualNo: row.entry?.reference || "",
    details: detailsText(s.t, bill.billNo, row), remarks: remarkParts(s.t, bill, row),
    type: stageText(s.t, { kind: row.kind as BillPaymentBill["kind"], stage: row.kind === "final" ? "final" : undefined }), typeSub: row.category === "business" ? s.t("type_invoice", "Invoice") : "",
    raw: row, amount: row.amount, rate: shownRate(row.factor, bill.operator), final: row.final, balance: row.balance,
  });
  // one list, on the screen and on paper (owner, 31-Dec-2026): the advances already paid on the bill, then the entries of this page
  const printed = [...advList.filter((x) => !rows.some((row) => row.id === x.id)), ...rows];
  const views: EntryView[] = printed.map(viewOf);
  const setReceipt = (row: BillPaymentRow) => setPrinting({ tab: "entry", index: Math.max(0, printed.findIndex((x) => x.id === row.id)) });
  const cols = visibleEntryColumns(bill, showBranch, hidden);

  const divideHead = bill.goods.find((g) => g.divideType)?.divideType || s.t("divide", "Divide");
  const priceHead = bill.goods.find((g) => g.priceType)?.priceType || s.t("price", "Price");
  const sub = (text: string) => (text ? <small>{text}</small> : null);
  const sign = (code: string, value: number) => <bdi dir="ltr"><CurrencySign code={code} /> {money2(value)}</bdi>;
  const cell = (row: BillPaymentRow, v: EntryView, key: EntryColumn) => {
    switch (key) {
      case "date": return <td key={key} className="whitespace-nowrap"><button type="button" data-testid="bpe-open-receipt" className="underline-offset-2 hover:text-blue-700 hover:underline" onClick={() => setReceipt(row)}><bdi dir="ltr">{v.serial}</bdi></button>{sub(v.date)}</td>;
      case "user": return <td key={key} className="whitespace-nowrap"><bdi>{v.userCode}</bdi>{sub(v.userName)}</td>;
      case "branch": return <td key={key} className="whitespace-nowrap">{role === "super"
        ? <span title={v.branchTip} className="cursor-help"><bdi>{v.branch}</bdi></span> : <bdi>{v.branch}</bdi>}</td>;
      case "type": return <td key={key} className="whitespace-nowrap">{v.type}{sub(v.typeSub)}</td>;
      case "dr": return <td key={key} className="acc"><span className="whitespace-nowrap"><bdi>{v.drNo}</bdi></span>{sub(v.drName)}</td>;
      case "cr": return <td key={key} className="acc"><span className="whitespace-nowrap"><bdi>{v.crNo}</bdi></span>{sub(v.crName)}</td>;
      case "roz": return <td key={key} className="whitespace-nowrap">{v.rozType}{sub(v.manualNo)}</td>;
      case "transfer": return <td key={key} className="[overflow-wrap:anywhere]">{v.transferNo ? <bdi dir="ltr">{v.transferNo.split("/").map((part, i) => <React.Fragment key={i}>{i ? <>/<wbr /></> : null}{part}</React.Fragment>)}</bdi> : "—"}</td>;
      case "rozno": return <td key={key} className="whitespace-nowrap" title={v.rozNo}><bdi dir="ltr">{v.rozShort}</bdi></td>;
      case "details": return <td key={key} className="rmk"><bdi>{v.remarks.join(", ") || "—"}</bdi></td>;
      case "amount": return <td key={key} className={cn(NUM, "font-semibold")}>{sign(bill.billCurrency, row.amount)}</td>;
      case "rate": return <td key={key} className={NUM}><bdi dir="ltr">{v.rate}</bdi></td>;
      case "final": return <td key={key} className={cn(NUM, "font-semibold")}>{sign(bill.finalCurrency, row.final)}</td>;
      case "balance": return <td key={key} className={cn(NUM, "font-semibold text-red-700")}>{sign(bill.billCurrency, row.balance)}</td>;
    }
  };
  const wide = cols.reduce((sum, key) => sum + WIDTH[key], ACTION_WIDTH);
  const entryTable = (list: BillPaymentRow[], testId: string) => (
        <div className="tw">
          <table data-testid={testId} data-no-cards style={{ tableLayout: "fixed", minWidth: Math.round(wide * 10.2) }}>
            <colgroup>{cols.map((key) => <col key={key} style={{ width: `${(WIDTH[key] / wide) * 100}%` }} />)}<col style={{ width: `${(ACTION_WIDTH / wide) * 100}%` }} /></colgroup>
            <thead><tr>
              {cols.map((key) => { const h = entryColumnLabel(s.t, bill, key); return <th key={key} className={cn("whitespace-nowrap", h.num && "r")}>{h.label}</th>; })}
              <th><span className="sr-only">{s.t("action", "Action")}</span></th>
            </tr></thead>
            <tbody>
              {list.map((row, index) => { const editable = rows.some((x) => x.id === row.id); return (
                <tr key={row.id} data-testid={editable ? "bpe-entry-row" : "bpe-advance-row"} className="cursor-pointer hover:bg-blue-50" title={s.t("open_receipt", "Open the receipt of this payment")}
                  onClick={(event) => { if (!(event.target as HTMLElement).closest("button, a") && !window.getSelection()?.toString()) setReceipt(row); }}>
                  {cols.map((key) => cell(row, views[printed.indexOf(row)] ?? viewOf(row, index), key))}
                  <td className="text-center">
                    <RowMenu label={s.t("action", "Action")} items={!editable ? [
                      { key: "view", label: s.t("view", "View"), icon: <Eye className="h-5 w-5" />, tone: "text-blue-700 dark:text-blue-300", run: () => setViewing(row) },
                    ] : [
                      { key: "view", label: s.t("view", "View"), icon: <Eye className="h-5 w-5" />, tone: "text-blue-700 dark:text-blue-300", run: () => setViewing(row) },
                      ...(canEdit ? [{ key: "edit", label: s.t("edit", "Edit"), icon: <Pencil className="h-5 w-5" />, tone: "text-orange-800 dark:text-orange-300", run: () => onEdit(row) }] : []),
                      { key: "print", label: s.t("print_entry", "Print entry"), icon: <Printer className="h-5 w-5" />, run: () => setReceipt(row) },
                    ]} />
                  </td>
                </tr>
              ); })}
              {(!list.length || (remainingView && !rows.length)) && <tr><td colSpan={cols.length + 1} className="py-6 text-center text-slate-600">{loading ? s.t("loading", "Loading entries…") : remainingView ? `${s.t("rem_empty", "No remaining payment entered yet. Due now")}: ${money2(bill.balance)} ${bill.billCurrency}${twoCurrencies ? ` (${money2(bill.balanceFinal)} ${bill.finalCurrency})` : ""}` : s.t("empty", "No payment has been entered for this bill yet.")}</td></tr>}
            </tbody>
          </table>
        </div>
  );
  const percent = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0), whole = (part: number, all: number) => { const p = Math.round(percent(part, all)); return `${part > 0.004 && part < all - 0.004 ? Math.min(99, Math.max(1, p)) : p}%`; };
  const both = (...parts: Array<string | null | undefined>) => (parts.some((x) => x) ? parts.map((x) => x || "—").join(" / ") : "");
  const card = (title: string, c: RecordCard["c"], a: BillAccount, co: AccountCompany | null, tag: "DR" | "CR"): RecordCard => ({ title, c, tag, main: a.name || a.no || "—", under: a.name ? a.no : "", rows: [
    [s.t("company_name", "Company name"), co?.name || a.company], [s.t("country_currency", "Country / Currency"), [co?.country, a.currency || bill.billCurrency].filter(Boolean).join(" / ")],
    [s.t("reg_tax", "Reg. / Tax no."), both(co?.registrationNo, co?.taxNo)], [s.t("contact_person", "Contact person"), co?.contactPerson],
    [s.t("phone_email", "Phone / Email"), both(co?.phone, co?.email)], [s.t("reg_address", "Registered address"), plainAddress(co?.address)]] });
  const bar: RecordCard["bar"] = [[s.t("paid", "Paid"), percent(bill.paid, bill.total), "#15803d", whole(bill.paid, bill.total)], [s.t("balance", "Balance"), percent(bill.balance, bill.total), "#e2b48a", whole(bill.balance, bill.total)]];
  const due = `${cur(bill.balance, bill.billCurrency)} ${w("left", "Left")}`, of = `${totalLabel}: ${cur(bill.total, bill.billCurrency)}${twoCurrencies ? `, ${cur(bill.totalFinal, bill.finalCurrency)}` : ""}`;
  const billCard: RecordCard = { title: loadingInfo?.loadingNo ? (sales ? s.t("rem_c1_s", "Sales booking & loading") : s.t("rem_c1", "Purchase booking & loading")) : w("bill_details", "Bill details"), c: "bl", main: bill.billNo.split(" · ")[0], under: `${w("bill_date", "Bill date")} ${day(bill.date)}`, rows: ([
    [s.t("rem_loading_serial", "Loading serial"), loadingInfo?.loadingNo], [s.t("rem_entry_of", "Entry of the bill"), loadingInfo?.entry ? `${loadingInfo.entry[0]} / ${loadingInfo.entry[1]}` : ""], [s.t("rem_bl_vessel", "B/L · vessel"), [loadingInfo?.bl, loadingInfo?.vessel].filter(Boolean).join(" · ")],
    [s.t("branch", "Branch"), bill.branch], [s.t("payment_type", "Payment type"), bill.paymentType],
    [s.t("goods_name", "Goods name"), [[[...new Set(bill.goods.map((g) => g.name).filter(Boolean))].join(" / "), [...new Set(bill.goods.map((g) => g.origin).filter(Boolean))].join(" / ")].filter(Boolean).join(", "), `${plain(bill.quantity)} ${bill.unit}`.trim()].filter(Boolean).join(" · ")],
    [s.t("gross_net", "Gross / Net weight"), `${plain(bill.gross)} / ${plain(bill.net)} ${s.t("kgs", "KGs")}`],
    [s.tGlobal("pjy.where", "Where the goods are"), bill.journey ? [journey.state(bill.journey), journey.count(bill.journey)].filter(Boolean).join(" · ") : bill.loaded ? [journey.loaded(bill.loaded), bill.loaded.state === "part" ? `${plain(bill.loaded.loaded)} / ${plain(bill.loaded.booked)}` : ""].filter(Boolean).join(" ") : ""],
    [s.t("rem_loading", "Loading"), bill.journey ? journey.loadingLine(bill.journey) : loadingInfo?.loadPlace || bill.loading], [s.t("rem_receiving", "Receiving"), bill.journey ? journey.receivingLine(bill.journey) : loadingInfo?.receivePlace ? [loadingInfo.receivePlace, loadingInfo.receiveDate ? day(loadingInfo.receiveDate) : ""].filter(Boolean).join(" · ") : bill.receiving], [s.t("rem_due", "Remaining date"), loadingInfo?.dueDate ? day(loadingInfo.dueDate) : ""], [s.t("rem_stage", "Stage"), loadingInfo?.stage],
  ] as RecordRow[]).filter(([, v]) => v && v !== "—") };
  // the payment is the fourth card on every bill, and the goods have a column for every detail (owner, 1-Jan-2027)
  const payCard: RecordCard = { title: s.t("payment_c", "Payment"), c: "am", main: due, under: of, rows: [
    ...(adv ? [[`${s.t("advance_amount", "Advance amount")} (${adv.percent}%)`, money2(adv.amount)] as const] : []),
    [paidLabel, money2(loadingInfo?.advanceCounted ?? bill.paid)], ...(adv ? [[w("advance_left", "Advance left"), money2(Math.max(0, adv.amount - bill.paid))] as const] : []), ...(twoCurrencies ? [[finalPaidLabel, cur(bill.paidFinal, bill.finalCurrency)] as const, [s.t("final_balance", "Final balance"), cur(bill.balanceFinal, bill.finalCurrency)] as const, [s.t("rate_short", "Rate"), rateText] as const] : []), [s.t("status", "Status"), statusText], ...(printed.length ? [[sales ? s.t("payments_received", "Payments received") : s.t("payments_made", "Payments made"), `${printed.length} · ${day(printed.map((x) => x.date).sort().pop() ?? "")}`] as const] : [])], bar };
  const [brand, setBrand] = useState<Branding | null>(null);
  useEffect(() => { let live = true; Promise.resolve(fetchBranding(bill.countryId ?? null)).then((x) => { if (live) setBrand(x ?? null); }).catch(() => {}); return () => { live = false; }; }, [bill.countryId]);
  // our own account without a company of its own belongs to the company of the bill's country, the one on top of the print
  const ours = (co: AccountCompany | null): AccountCompany | null => (!brand ? co : { ...co, name: co?.name || brandingName(brand, s.lang) || brand.legalName, country: co?.country || bill.country, registrationNo: co?.registrationNo || brand.registrationNumber, taxNo: co?.taxNo || brand.taxNumber, phone: co?.phone || brand.phone, email: co?.email || brand.email, address: co?.address || brand.address, contactPerson: co?.contactPerson });
  const sellerSaved = useAccountCompany(bill.side, bill.salesAccount.no, s.lang), buyerSaved = useAccountCompany(bill.side, bill.purchaseAccount.no, s.lang);
  const sellerCompany = sales ? ours(sellerSaved) : sellerSaved, buyerCompany = sales ? buyerSaved : ours(buyerSaved);
  // the seller first and then the buyer, on a sale and on a purchase alike
  const accountCards = [card(sales ? w("sales_account", "Sales account") : w("supplier_account", "Supplier account"), "cr", bill.salesAccount, sellerCompany, "CR"),
    card(sales ? w("customer_account", "Customer account") : w("purchase_account", "Purchase account"), "dr", bill.purchaseAccount, buyerCompany, "DR")];
  const view: RecordView = {
    title: pageTitle(s.t, bill), no: bill.billNo, sub: [day(bill.date), bill.country, bill.branch, (sales ? bill.purchaseAccount : bill.salesAccount).name].filter((x) => x && x !== "—").join(" · "), status: statusText, ok: status.state === "paid",
    sections: [
      { key: "cards", title: w("cards", "Bill and accounts"), cards: [billCard, ...accountCards, payCard] },
      { key: "goods", title: remainingView ? (loadingInfo?.loadingNo ? s.t("rem_goods_loading", "Goods of this loading") : s.t("rem_goods_bill", "Goods of this bill")) : s.t("goods", "Goods"), table: {
        cols: [["#"], [s.t("goods_name", "Goods name")], [s.t("brand", "Brand")], [s.t("size", "Size")], [s.t("hs_code", "HS code")], [s.t("origin", "Origin")], [s.t("quantity", "Quantity"), 1], [`${s.t("gw", "G.W")} / ${s.t("nw", "N.W")} ${s.t("kgs", "KGs")}`, 1], [divideHead, 1], [priceHead, 1], [sales ? s.t("sales_amount", "Sales amount") : s.t("purchase_amount", "Purchase amount"), 1], ...(twoCurrencies ? [[s.t("goods_final", "Final amount"), 1] as const] : [])],
        rows: bill.goods.map((g, i) => [String(i + 1), [g.name || "—"], g.brand || "—", g.size || "—", g.hsCode || "—", g.origin || "—", [plain(g.quantity), g.qtyName || ""],
          { pairs: [[s.t("gw", "G.W"), `${plain(g.gross)} ${s.t("kgs", "KGs")}`], [s.t("nw", "N.W"), `${plain(g.net)} ${s.t("kgs", "KGs")}`]] as const }, [plain(divideTotalOf(g)), (g.divideType || "").replace(/^D\//i, "")], [g.price ? money2(g.price) : "—", g.priceType || g.per || "", g.freight ? `+ ${money2(g.freight)} ${s.tGlobal("ls.freight", "Freight")}` : ""], [cur(g.amount, bill.billCurrency)], ...(twoCurrencies ? [[cur(g.final, bill.finalCurrency)]] : [])]),
        empty: s.t("no_goods", "No goods are saved on this bill."),
      } },
    ],
  };
  return (
    <>
      <RecordWindow compact lang={lang} view={view} onClose={onBack} formKey="record|bill-payment" testId="bill-payment-screen" closeTestId="bpe-back"
        action={<button type="button" className="fk pr" data-testid="bpe-new" disabled={!canAdd} onClick={onNew}>+ {sales ? s.t("new_entry_s", "New receipt entry") : s.t("new_entry", "New payment entry")}</button>}
        menu={<RowMenu testId="bpe-menu" className="fk" label={s.t("more", "PDF, print, WhatsApp")} items={[
          { key: "pdf", label: s.t("download_pdf", "Download PDF"), icon: <FileText className="h-5 w-5" />, run: () => setPrinting({ tab: "statement", index: 0, start: "pdf" }) },
          { key: "print", label: s.t("print", "Print"), icon: <Printer className="h-5 w-5" />, run: () => setPrinting({ tab: "statement", index: 0 }) },
          { key: "whatsapp", label: s.t("send_whatsapp", "Send PDF on WhatsApp"), icon: <MessageCircle className="h-5 w-5" />, run: () => setPrinting({ tab: "statement", index: 0, start: "whatsapp" }) },
        ]} />}
        notice={notice ? <div className="sc nts" role="status">{notice}</div> : null}>
        <section className="sc">
          <div className="hrow"><h2>{sales ? s.t("payments_received", "Payments received") : s.t("payments_made", "Payments made")}</h2>
            <ColumnsChooser say={s.t} hidden={hidden} onChange={changeHidden} options={visibleEntryColumns(bill, showBranch, []).map((key) => ({ key, label: entryColumnLabel(s.t, bill, key).label }))} /></div>
          {entryTable(printed, "bpe-entries")}
        </section>
      </RecordWindow>
      {viewing && <PaymentEntryView lang={lang} bill={bill} row={viewing} onClose={() => setViewing(null)}
        onEdit={canEdit ? () => { const row = viewing; setViewing(null); onEdit(row); } : undefined}
        onPrint={() => { const row = viewing; setViewing(null); setReceipt(row); }} />}
      {printing && <BillPaymentPrintViewer lang={s.lang} dir={s.dir} say={s.t} bill={bill} entries={views} showBranch={showBranch} cards={{ detail: billCard, accounts: accountCards, pay: payCard }}
        kindTitle={pageTitle(s.t, bill)} start={printing.start} rateText={twoCurrencies ? rateText : ""} printedBy={scope.userName || bill.user}
        tab={printing.tab} entryIndex={printing.index} orderLabel={sales ? s.t("p_order_s", "Sales order") : s.t("p_order", "Purchase order")}
        onOrder={onPrintBill} onClose={() => setPrinting(null)} />}
    </>
  );
}
