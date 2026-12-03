"use client";

import React from "react";
import { Building2, CreditCard, Package, Truck, Users } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import { salesBookingTotals } from "@/lib/sales/plan-b";

const hues = {
  blue: "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/35",
  amber: "border-amber-200 bg-amber-50/55 dark:border-amber-900 dark:bg-amber-950/30",
  green: "border-emerald-200 bg-emerald-50/55 dark:border-emerald-900 dark:bg-emerald-950/30",
  violet: "border-violet-200 bg-violet-50/55 dark:border-violet-900 dark:bg-violet-950/30",
};
const heads = { blue: "bg-blue-700", amber: "bg-amber-700", green: "bg-emerald-700", violet: "bg-violet-700" };

const labels = {
  "Advance %": ["ایڈوانس ٪", "الدفعة المقدمة ٪", "درصد پیش‌پرداخت", "د مخکېنۍ تادیې سلنه"],
  "Branch & Booking": ["برانچ اور بکنگ", "الفرع والحجز", "شعبه و رزرو", "څانګه او بکنګ"],
  "Direct Entry": ["براہِ راست اندراج", "إدخال مباشر", "ورود مستقیم", "مستقیم ثبت"],
  "Final Verification & Transfer": ["حتمی تصدیق اور منتقلی", "التحقق النهائي والتحويل", "تأیید نهایی و انتقال", "وروستی تایید او لېږد"],
  "Empty KG per Unit": ["فی یونٹ خالی وزن (کلو)", "الوزن الفارغ لكل وحدة (كجم)", "وزن خالی هر واحد (کیلوگرم)", "د هر واحد تش وزن (کیلوګرام)"],
  "Gross KG per Unit": ["فی یونٹ مجموعی وزن (کلو)", "الوزن الإجمالي لكل وحدة (كجم)", "وزن ناخالص هر واحد (کیلوگرم)", "د هر واحد ټول وزن (کیلوګرام)"],
  "Final Voucher": ["حتمی واؤچر", "القسيمة النهائية", "سند نهایی", "وروستی واوچر"],
  "From Stock": ["اسٹاک سے", "من المخزون", "از موجودی", "له زېرمې څخه"],
  "Goods Entry Remarks": ["سامان کے اندراج کے ریمارکس", "ملاحظات إدخال البضائع", "یادداشت ورود کالا", "د توکو د ثبت یادښتونه"],
  "Per KG": ["فی کلو", "لكل كيلوجرام", "به‌ازای هر کیلوگرم", "پر کیلوګرام"],
  "Per Unit": ["فی یونٹ", "لكل وحدة", "به‌ازای هر واحد", "پر واحد"],
  "Price Basis": ["قیمت کی بنیاد", "أساس السعر", "مبنای قیمت", "د بیې بنسټ"],
  "Separate managed and legacy stock into different bookings before transfer.": [
    "منتقلی سے پہلے منظم اور پرانے اسٹاک کو الگ بکنگ میں رکھیں۔",
    "افصل المخزون المُدار والمخزون القديم في حجوزات مختلفة قبل التحويل.",
    "پیش از انتقال، موجودی مدیریت‌شده و قدیمی را در رزروهای جداگانه قرار دهید.",
    "له لېږد مخکې اداره شوې او پخوانۍ زېرمه په جلا بکنګونو کې واچوئ.",
  ],
  "Remarks & Note": ["نوٹس اور تفصیل", "الملاحظات والتفاصيل", "یادداشت‌ها و توضیحات", "یادښتونه او تشریحات"],
};
export function salesPlanLabel(lang, label) {
  return labels[label]?.[["ur", "ar", "fa", "ps"].indexOf(lang)] || translateHeader(lang, label);
}

export function SalesPlanCard({ title, Icon, rows, tone = "blue", children }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-xl border ${hues[tone]}`}>
      <h3 className={`flex items-center gap-2 px-3 py-2 text-xs font-bold text-white ${heads[tone]}`}>
        {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}{title}
      </h3>
      {rows && <dl className="grid px-3 py-2 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-2 border-b border-current/10 py-1.5 last:border-0">
            <dt className="min-w-0 break-words text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-end font-semibold"><bdi>{value === "" || value == null ? "—" : value}</bdi></dd>
          </div>
        ))}
      </dl>}
      {children}
    </section>
  );
}

export function SalesPlanIdentity({ form, lang }) {
  const tr = label => salesPlanLabel(lang, label);
  const identify = (prefix) => [
    ["Account Code", form[prefix + "AccountNo"]], ["Account Name", form[prefix + "AccountName"]],
    ["Company Name", form[prefix + "CompanyName"]], ["Address", form[prefix + "CompanyAddress"] || form[prefix + "Address"]],
    ["Phone", form[prefix + "AccountPhone"] || form[prefix + "AccountMobile"]],
    ["Currency", form[prefix + "AccountCurrency"]],
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="sales-plan-identity">
      <SalesPlanCard title={tr("Branch & Booking")} Icon={Building2} rows={[
        ["Branch", form.cityBranchName || form.branchName], ["Branch Code", form.branchCode], ["Country", form.countryName || form.branchCountry],
        ["Booking No", form.salesOrderNo], ["Booking Date", form.salesDate], ["Created By", form.userName],
        ["Payment Type", tr(form.paymentType || "")], ["Ship Type", tr(form.shippingMode || form.shipmentType || "")],
      ].map(([label, value]) => [tr(label), value])} />
      <SalesPlanCard title={tr("Customer Account (DR)")} tone="amber" Icon={Users} rows={identify("customer").map(([label, value]) => [tr(label), value])} />
      <SalesPlanCard title={tr("Sales Account (CR)")} tone="green" Icon={Users} rows={identify("sales").map(([label, value]) => [tr(label), value])} />
    </div>
  );
}

const reportNoteLabels = {
  loadingReport: "Loading Report",
  paymentReport: "Payment Report",
  goodsEntryRemarks: "Goods Entry Remarks",
  orderReportRemarks: "Goods Report",
  notifyPartyReport: "Notify Party Report",
};

export function SalesPlanReportNotes({ form, lang, fields = Object.keys(reportNoteLabels), className = "", empty = null }) {
  const notes = fields.filter(field => typeof form[field] === "string" && form[field].trim());
  if (!notes.length) return empty;
  return (
    <dl className={`space-y-2 text-xs ${className}`}>
      {notes.map(field => (
        <div key={field} className="rounded-md border border-current/10 p-2">
          <dt className="font-bold">{salesPlanLabel(lang, reportNoteLabels[field])}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words" dir="auto">{form[field]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SalesPlanSummaries({ form, goodsEntries, lang, notes = false }) {
  const tr = label => salesPlanLabel(lang, label);
  const totals = salesBookingTotals(form, goodsEntries);
  const number = (value, digits = 3) => Number(value).toLocaleString(lang, { maximumFractionDigits: digits });
  const amount = map => Array.from(map, ([currency, value]) => `${currency} ${Number(value).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" · ");
  const rows = list => list.map(([label, value]) => [tr(label), value]);
  const quantity = Array.from(totals.quantity, ([unit, value]) => [number(value), unit].filter(Boolean).join(" ")).join(" · ");
  const remarks = (...fields) => notes && <SalesPlanReportNotes form={form} lang={lang} fields={fields} className="mx-3 mb-3" />;
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="sales-plan-summaries">
      <SalesPlanCard title={tr("Loading & Receiving")} Icon={Truck} rows={rows([
        ["Loading Country", form.loadingCountry], ["Loading Port", form.loadingPort || form.salesPortOfLoading], ["Loading Date", form.loadingDate],
        ["Receiving Country", form.receivingCountry || form.receivedCountry], ["Receiving Port", form.receivingPort || form.receivedPort || form.salesPortOfDischarge],
        ["Receiving Date", form.receivingDate || form.receivedDate], ["Ship Type", tr(form.shippingMode || form.shipmentType || "")],
      ])}>{remarks("loadingReport")}</SalesPlanCard>
      <SalesPlanCard title={tr("Payment Details")} Icon={CreditCard} tone="violet" rows={rows([
        ["Payment Type", tr(form.paymentType || "")], ["Total Sales Amount", amount(totals.original)], ["Final Amount", amount(totals.settlement)],
        ["Exchange Rate", totals.rate.ok && totals.sales !== totals.final ? `${totals.rate.operator === "/" ? "÷" : "×"} ${totals.rate.rate}` : null],
        ["Advance Date", form.advancePaymentDate], ["Final Payment Date", form.paymentDate || form.remainingPaymentDate || form.finalPaymentDate],
      ])}>{remarks("paymentReport")}</SalesPlanCard>
      <SalesPlanCard title={tr("Goods Summary")} Icon={Package} tone="green" rows={rows([
        ["Total Items", goodsEntries.length], ["Total Qty", quantity], ["Total Net Weight", goodsEntries.length ? `${number(totals.net)} kg` : null],
        ["Total Gross Weight", goodsEntries.length ? `${number(totals.gross)} kg` : null],
      ])}>{remarks("goodsEntryRemarks", "orderReportRemarks")}</SalesPlanCard>
    </div>
  );
}

export function SalesPlanTransferEvidence({ lang, isTransferred, order = {}, confirmation }) {
  const tr = label => salesPlanLabel(lang, label);
  const trace = confirmation?.transferVerification || order.form_data?.transferVerification || {};
  const confirmed = confirmation?.ledgerPostingStatus === "posted" || order.ledger_posting_status === "posted";
  const workflow = order.form_data?.workflow;
  const incomplete = !confirmed && !isTransferred && Boolean(workflow?.transferPostedPaymentId) && workflow?.transferStatus !== "transferred";
  return <SalesPlanCard title={tr("Transfer Status")} Icon={CreditCard} tone={confirmed ? "green" : "blue"} rows={[
    [tr("Status"), confirmed ? tr("Transferred / Completed") : incomplete ? tr("Posted — status incomplete") : isTransferred ? t(lang, "sales.transferred_status_word", "Transferred") : t(lang, "sales.pending_transfer_status_word", "Pending Transfer")],
    ...(confirmed ? [
      [tr("VR (Voucher) Serial No."), trace.voucherNo], [tr("DR Serial No."), trace.debitSerial], [tr("CR Serial No."), trace.creditSerial],
      [tr("Transfer Date & Time"), trace.postedAt ? new Date(trace.postedAt).toLocaleString(lang, { timeZone: "Asia/Dubai" }) : null],
      [tr("Transferred By"), trace.userName],
    ] : []),
  ]} />;
}
