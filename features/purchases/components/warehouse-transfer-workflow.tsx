"use client";

import React, { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowRightLeft, Loader2, MoreHorizontal, Warehouse } from "lucide-react";
import { warehouseEntryUnavailable } from "@/features/stock/components/warehouse-register-row-actions";
import type { useErpScreen } from "@/lib/i18n/use-erp-screen";

type S = ReturnType<typeof useErpScreen>;
type RecordRow = Record<string, any>;
export type WarehouseWrite = (
  method: string, url: string, body?: unknown
) => Promise<{ ok: boolean; data: RecordRow; error: string; code?: string }>;

const labels = {
  title: ["Warehouse stock transfer", "گودام اسٹاک ٹرانسفر", "نقل مخزون المستودع", "انتقال موجودی انبار", "د ګودام د موجودۍ لېږد"],
  warning: ["This purchase bill has already been transferred to a warehouse.", "یہ خریداری بل پہلے ہی گودام میں منتقل ہو چکا ہے۔", "سبق نقل بضاعة فاتورة الشراء هذه إلى مستودع.", "کالای این فاکتور خرید قبلاً به انبار منتقل شده است.", "د پېرود د دې بل مال مخکې ګودام ته لېږدول شوی دی."],
  choose: ["Select…", "منتخب کریں…", "اختر…", "انتخاب کنید…", "وټاکئ…"],
  source: ["Lot and current stock location", "لاٹ اور اسٹاک کی موجودہ جگہ", "الدفعة وموقع المخزون الحالي", "بچ و محل فعلی موجودی", "لاټ او د موجودۍ اوسنی ځای"],
  noStock: ["No available quantity at a recorded location.", "درج شدہ جگہ پر کوئی مقدار دستیاب نہیں۔", "لا توجد كمية متاحة في موقع مسجّل.", "در محل ثبت‌شده مقداری در دسترس نیست.", "په ثبت شوي ځای کې موجود مقدار نشته."],
  unassigned: ["Purchase location", "خریداری کی جگہ", "موقع الشراء", "محل خرید", "د پېرود ځای"],
  dest: ["Destination warehouse", "منزل کا گودام", "المستودع الوجهة", "انبار مقصد", "د منزل ګودام"],
  warehouse: ["Current warehouse", "موجودہ گودام", "المستودع الحالي", "انبار فعلی", "اوسنی ګودام"],
  account: ["Warehouse account number", "گودام اکاؤنٹ نمبر", "رقم حساب المستودع", "شماره حساب انبار", "د ګودام د حساب شمېره"],
  country: ["Country", "ملک", "الدولة", "کشور", "هېواد"],
  mainBranch: ["Main branch", "مین برانچ", "الفرع الرئيسي", "شعبه اصلی", "اصلي څانګه"],
  cityBranch: ["City branch", "شہری برانچ", "فرع المدينة", "شعبه شهری", "ښاري څانګه"],
  bill: ["Original purchase bill number", "اصل خریداری بل نمبر", "رقم فاتورة الشراء الأصلية", "شماره فاکتور اصلی خرید", "د پېرود د اصلي بل شمېره"],
  transfer: ["Previous transfer number", "گزشتہ ٹرانسفر نمبر", "رقم النقل السابق", "شماره انتقال قبلی", "د پخواني لېږد شمېره"],
  original: ["Original quantity", "اصل مقدار", "الكمية الأصلية", "مقدار اولیه", "اصلي مقدار"],
  available: ["Available quantity", "دستیاب مقدار", "الكمية المتاحة", "مقدار قابل‌دسترس", "موجود مقدار"],
  gross: ["Gross weight (kg)", "مجموعی وزن (کلوگرام)", "الوزن الإجمالي (كغ)", "وزن ناخالص (کیلوگرم)", "ناخالص وزن (کیلوګرام)"],
  net: ["Net weight (kg)", "خالص وزن (کلوگرام)", "الوزن الصافي (كغ)", "وزن خالص (کیلوگرم)", "خالص وزن (کیلوګرام)"],
  date: ["Transfer date and time", "ٹرانسفر کی تاریخ اور وقت", "تاريخ ووقت النقل", "تاریخ و زمان انتقال", "د لېږد نېټه او وخت"],
  by: ["Transferred by", "ٹرانسفر کرنے والا", "نفّذ النقل", "انتقال‌دهنده", "لېږد کوونکی"],
  review: ["Review or start transfer", "ٹرانسفر کا جائزہ لیں یا شروع کریں", "مراجعة النقل أو بدءه", "بازبینی یا شروع انتقال", "لېږد وڅېړئ یا پیل یې کړئ"],
  dispatch: ["Loading & Warehouse Transfer", "لوڈنگ اور گودام ٹرانسفر", "التحميل والنقل بين المستودعات", "بارگیری و انتقال بین انبارها", "بارول او د ګودامونو ترمنځ لېږد"],
  correct: ["Wrong Warehouse Correction", "غلط گودام کی تصحیح", "تصحيح المستودع الخطأ", "اصلاح انبار اشتباه", "د ناسم ګودام سمون"],
  allocation: ["Initial Warehouse Allocation", "گودام میں پہلی بار اندراج", "التخصيص الأولي للمستودع", "تخصیص اولیه انبار", "ګودام ته لومړنی تخصیص"],
  cancel: ["Cancel", "منسوخ کریں", "إلغاء", "لغو", "لغوه"],
  approval: ["These goods were already transferred. Only an authorized approver can transfer them again.", "یہ مال پہلے ہی ٹرانسفر ہو چکا ہے۔ دوبارہ ٹرانسفر صرف مجاز منظوری دینے والا کر سکتا ہے۔", "سبق نقل هذه البضاعة. لا يمكن نقلها مرة أخرى إلا من جهة مخوّلة بالموافقة.", "این کالا قبلاً منتقل شده است. انتقال دوباره فقط توسط تأییدکننده مجاز ممکن است.", "دا مال مخکې لېږدول شوی دی. بیا لېږد یوازې واکمن تأییدوونکی کولای شي."],
  correctionUnavailable: ["No single confirmed incoming transfer matches this entire available placement. Reconcile this lot before correcting it.", "اس پوری دستیاب مقدار سے ایک بھی تصدیق شدہ وصولی مطابقت نہیں رکھتی۔ تصحیح سے پہلے لاٹ کی پڑتال کریں۔", "لا يطابق أي نقل وارد مؤكّد إجمالي الكمية المتاحة هنا. سوِّ الدفعة قبل التصحيح.", "هیچ دریافت تأییدشده‌ای با کل موجودی این محل مطابقت ندارد. پیش از اصلاح، بچ را تطبیق دهید.", "له دې ټول موجود مقدار سره هېڅ یو تایید شوی راتلونکی لېږد برابر نه دی. له سمون مخکې دا لاټ پرتله کړئ."],
  qty: ["Quantity to transfer", "منتقل کرنے کی مقدار", "الكمية المطلوب نقلها", "مقدار انتقال", "د لېږد مقدار"],
  vehicle: ["Truck or container number", "ٹرک یا کنٹینر نمبر", "رقم الشاحنة أو الحاوية", "شماره کامیون یا کانتینر", "د لارۍ یا کانتینر شمېره"],
  driver: ["Driver name", "ڈرائیور کا نام", "اسم السائق", "نام راننده", "د موټرچلوونکي نوم"],
  phone: ["Driver phone", "ڈرائیور کا فون", "هاتف السائق", "تلفن راننده", "د موټرچلوونکي ټیلیفون"],
  dispatchDate: ["Dispatch date", "روانگی کی تاریخ", "تاريخ الإرسال", "تاریخ ارسال", "د لېږلو نېټه"],
  details: ["Transport details", "ٹرانسپورٹ تفصیل", "تفاصيل النقل", "جزئیات حمل‌ونقل", "د ترانسپورټ جزییات"],
  reason: ["Reason (required)", "وجہ (لازمی)", "السبب (مطلوب)", "دلیل (الزامی)", "دلیل (اړین)"],
  notes: ["Notes", "نوٹس", "ملاحظات", "یادداشت‌ها", "یادښتونه"],
  confirm: ["Confirm", "تصدیق کریں", "تأكيد", "تأیید", "تایید کړئ"],
  receipt: ["Confirm unloading & receipt", "اتارنے اور وصولی کی تصدیق", "تأكيد التفريغ والاستلام", "تأیید تخلیه و دریافت", "د کښته کولو او ترلاسه کولو تایید"],
  receivedCheck: ["I confirm the goods were unloaded and physically received at the destination.", "میں تصدیق کرتا ہوں کہ مال منزل پر اتار کر وصول کیا گیا۔", "أؤكد تفريغ البضاعة واستلامها فعليًا في الوجهة.", "تأیید می‌کنم کالا در مقصد تخلیه و تحویل گرفته شده است.", "تاییدوم چې مال په منزل کې کښته او ترلاسه شو."],
  rack: ["Destination rack/bin (optional)", "منزل کا ریک یا خانہ (اختیاری)", "رف الوجهة أو الخانة (اختياري)", "قفسه یا خانه مقصد (اختیاری)", "د منزل المارۍ یا خانه (اختیاري)"],
  reverse: ["Reverse Transfer", "ٹرانسفر واپس کریں", "عكس النقل", "برگشت انتقال", "لېږد بېرته وګرځوئ"],
  reverseText: ["Reverse an erroneous record only. Use Loading & Warehouse Transfer if stock physically moves.", "صرف غلط اندراج واپس کریں۔ مال واقعی منتقل ہو تو لوڈنگ اور گودام ٹرانسفر استعمال کریں۔", "اعكس السجل الخاطئ فقط. استخدم التحميل والنقل إذا انتقل المخزون فعليًا.", "فقط ثبت اشتباه را برگردانید. برای جابه‌جایی واقعی از بارگیری و انتقال انبار استفاده کنید.", "یوازې ناسم ثبت بېرته وګرځوئ. د مال د حقیقي لېږد لپاره د بارولو لاره وکاروئ."],
  actions: ["Transfer actions", "ٹرانسفر کے اختیارات", "إجراءات النقل", "عملیات انتقال", "د لېږد کړنې"],
  allocated: ["Warehouse allocation recorded.", "گودام میں اندراج ہو گیا۔", "تم تسجيل تخصيص المستودع.", "تخصیص انبار ثبت شد.", "د ګودام تخصیص ثبت شو."],
  dispatched: ["Dispatched. The quantity is now in transit.", "مال روانہ ہو گیا۔ یہ مقدار اب راستے میں ہے۔", "تم الإرسال. الكمية الآن قيد النقل.", "ارسال شد. مقدار اکنون در راه است.", "مال ولېږل شو؛ دا مقدار اوس په لاره کې دی."],
  corrected: ["Warehouse corrected. The original transfer remains in the history.", "گودام درست ہو گیا۔ اصل ٹرانسفر ہسٹری میں محفوظ ہے۔", "تم تصحيح المستودع مع إبقاء النقل الأصلي في السجل.", "انبار اصلاح شد و انتقال اولیه در تاریخچه محفوظ است.", "ګودام سم شو؛ اصلي لېږد په تاریخچه کې پاتې دی."],
  received: ["Receipt confirmed. Stock is now at the destination.", "وصولی کی تصدیق ہو گئی۔ مال اب منزل پر ہے۔", "تم تأكيد الاستلام. المخزون الآن في الوجهة.", "دریافت تأیید شد. موجودی اکنون در مقصد است.", "رسید تایید شو؛ موجودي اوس په منزل کې ده."],
  alreadyReversed: ["This transfer has already been reversed. Duplicate reversal is not allowed.", "یہ ٹرانسفر پہلے ہی واپس ہو چکا ہے۔ دوبارہ واپسی کی اجازت نہیں۔", "تم عكس هذا النقل مسبقًا. لا يُسمح بالعكس المكرر.", "این انتقال قبلاً برگردانده شده است. برگشت تکراری مجاز نیست.", "دا لېږد مخکې بېرته ګرځول شوی دی. بیا بېرته ګرځول اجازه نه لري."],
  reversed: ["Transfer reversed. Its history was preserved.", "ٹرانسفر واپس کر دیا گیا۔ اصل ہسٹری محفوظ ہے۔", "تم عكس النقل مع حفظ سجله.", "انتقال برگردانده شد و تاریخچه حفظ شد.", "لېږد بېرته وګرځول شو او تاریخچه خوندي ده."],
  initialize: ["Prepare the posted bill’s stock lots", "پوسٹ شدہ بل کے اسٹاک لاٹ تیار کریں", "تهيئة دفعات مخزون الفاتورة المرحّلة", "آماده‌سازی بچ‌های موجودی فاکتور ثبت‌شده", "د ثبت شوي بل د موجودۍ لاټونه چمتو کړئ"],
  initialized: ["Posted bill’s lot records are ready.", "پوسٹ شدہ بل کے لاٹ ریکارڈ تیار ہیں۔", "سجلات دفعات الفاتورة المرحّلة جاهزة.", "سوابق بچ‌های فاکتور ثبت‌شده آماده است.", "د ثبت شوي بل د لاټ اسناد چمتو دي."],
  prepareText: ["Create stock lot records from the posted purchase only. This does not make a warehouse transfer or post a bill.", "صرف پوسٹ شدہ خریداری سے اسٹاک لاٹ ریکارڈ تیار ہوں گے۔ اس سے گودام ٹرانسفر یا مالی پوسٹنگ نہیں ہوتی۔", "أنشئ سجلات الدفعات من الشراء المرحّل فقط. لا ينشئ هذا نقلاً أو ترحيلاً مالياً.", "سوابق بچ را فقط از خرید ثبت‌شده بسازید. این کار انتقال یا ثبت مالی انجام نمی‌دهد.", "د موجودۍ لاټونه یوازې له ثبت شوي پېرود څخه جوړېږي. دا کار نه لېږد کوي او نه مالي ثبت."],
  unloadingDate: ["Unloading date", "مال اتارنے کی تاریخ", "تاريخ التفريغ", "تاریخ تخلیه", "د کښته کولو نېټه"],
  receivedDate: ["Receipt date", "وصولی کی تاریخ", "تاريخ الاستلام", "تاریخ دریافت", "د ترلاسه کولو نېټه"],
  unloadingDetails: ["Unloading and receipt details", "مال اتارنے اور وصولی کی تفصیل", "تفاصيل التفريغ والاستلام", "جزئیات تخلیه و دریافت", "د کښته کولو او ترلاسه کولو جزییات"],
  alertHint: ["Use the recorded warehouse as the source. Do not allocate these goods directly to another warehouse.", "درج شدہ گودام سے اگلی کارروائی کریں۔ یہ مال دوسرے گودام کو براہِ راست مختص نہ کریں۔", "استخدم المستودع المسجّل كمصدر. لا تخصّص هذه البضاعة مباشرة لمستودع آخر.", "از انبار ثبت‌شده به‌عنوان مبدأ استفاده کنید. کالا را مستقیم به انبار دیگری تخصیص ندهید.", "ثبت شوی ګودام د سرچینې په توګه وکاروئ. دا مال بل ګودام ته په مستقیم ډول مه ځانګړی کوئ."],
  stale: ["Stock changed after you opened this form. Refresh and review its current location and quantity before trying again.", "فارم کھولنے کے بعد اسٹاک بدل گیا۔ دوبارہ کوشش کرنے سے پہلے موجودہ جگہ اور مقدار تازہ کرکے دیکھیں۔", "تغيّر المخزون بعد فتح النموذج. حدّث الموقع والكمية الحاليين وراجعهما قبل المحاولة مجددًا.", "موجودی پس از باز کردن فرم تغییر کرد. پیش از تلاش دوباره، محل و مقدار فعلی را تازه‌سازی و بازبینی کنید.", "له فورم پرانیستلو وروسته موجودي بدله شوه. له بیا هڅې مخکې اوسنی ځای او مقدار تازه او وګورئ."],
  refresh: ["Refresh stock positions", "اسٹاک کی جگہیں تازہ کریں", "تحديث مواقع المخزون", "تازه‌سازی محل‌های موجودی", "د موجودۍ ځایونه تازه کړئ"],
  sourceRecovery: ["I confirm the goods never left the source or have physically returned there.", "میں تصدیق کرتا ہوں کہ مال ذریعہ گودام سے نکلا نہیں یا حقیقتاً وہاں واپس آ چکا ہے۔", "أؤكد أن البضاعة لم تغادر المصدر أو عادت إليه فعليًا.", "تأیید می‌کنم کالا از مبدأ خارج نشده یا عملاً به آنجا برگشته است.", "تاییدوم چې مال له سرچینې نه دی وتلی یا په حقیقت کې بېرته ورغلی دی."],
  permission: ["Your current role cannot change warehouse stock.", "آپ کے موجودہ کردار کو گودام اسٹاک بدلنے کی اجازت نہیں۔", "دورك الحالي لا يسمح بتغيير مخزون المستودع.", "نقش فعلی شما اجازه تغییر موجودی انبار را ندارد.", "اوسنی رول مو د ګودام د موجودۍ د بدلولو اجازه نه لري."],
  notPosted: ["Only a posted purchase with recorded lot balances can be transferred here.", "صرف پوسٹ شدہ خریداری اور درج شدہ لاٹ بیلنس یہاں منتقل ہو سکتا ہے۔", "لا يمكن النقل هنا إلا لشراء مُرحّل بأرصدة دفعات مسجلة.", "فقط خرید ثبت‌شده با موجودی بچ ثبت‌شده قابل انتقال است.", "دلته یوازې ثبت شوی پېرود له ثبت شوې لاټ موجودۍ سره لېږدول کېږي."],
} as const;

const t = (s: S, key: keyof typeof labels) =>
  labels[key][({ en: 0, ur: 1, ar: 2, fa: 3, ps: 4 } as const)[s.lang] ?? 0];

const fmt = (n: unknown) => n == null || n === "" || !Number.isFinite(Number(n))
  ? "—" : Number(n).toLocaleString("en", { maximumFractionDigits: 4 });
const show = (v: unknown) => v == null || v === "" ? "—" : String(v);
const when = (s: S, raw: unknown) => {
  if (raw == null || raw === "") return "—";
  const date = new Date(String(raw));
  return Number.isNaN(date.getTime()) ? String(raw) : date.toLocaleString(s.lang, { dateStyle: "medium", timeStyle: "short" });
};
const control = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primary = btn + " border-blue-800 bg-blue-800 text-white";
const secondary = btn + " border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const field = "min-w-0 space-y-1 text-sm font-semibold";
const choices = (lot: RecordRow) => Array.isArray(lot.stock) ? lot.stock : [];
export type WarehouseEntrySource = { lotId: string; warehouseId: string };

type Position = { key: string; lot: RecordRow; row: RecordRow };
type Operation = "warning" | "allocate" | "dispatch" | "correct";

export function availableWarehouseSources(lots: RecordRow[]): Position[] {
  return lots.flatMap(lot => choices(lot).filter((row: RecordRow) => (
    row.state === "available" && Number.isFinite(Number(row.qty)) && Number(row.qty) > 0
    && lot.id && row.id
  )).map((row: RecordRow) => ({
    lot, row,
    key: JSON.stringify([lot.id, row.id, row.warehouse_id, row.location_label, row.rack_bin]),
  })));
}

export function previousTransferAtPosition(source: Position, transfers: RecordRow[]) {
  const { lot, row } = source;
  if (!row.warehouse_id) return undefined;
  return transfers.find(tr => tr.lot_id === lot.id && tr.dest_warehouse_id === row.warehouse_id
    && ["completed", "received"].includes(tr.status)
    && (tr.dest_rack_bin ?? "") === (row.rack_bin ?? ""));
}

export function correctionEligible(source: Position, previous: RecordRow | undefined) {
  return !!previous?.id && Number.isFinite(Number(previous.qty))
    && Number(previous.qty) > 0 && Number(previous.qty) === Number(source.row.qty);
}

function Dialog({ title, s, children, close }: { title: string; s: S; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
    return () => { if (element.open && typeof element.close === "function") element.close(); };
  }, []);
  return <dialog ref={ref} dir={s.dir} aria-label={title}
    className="m-auto max-h-[90dvh] w-[calc(100%-1.25rem)] max-w-2xl overflow-y-auto rounded-xl border border-slate-300 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="border-b border-slate-200 bg-blue-50 px-4 py-3 font-black dark:border-slate-700 dark:bg-slate-800">
      <h2>{title}</h2>
    </header>
    <div className="space-y-4 p-4">{children}</div>
  </dialog>;
}

function WarehouseSummary({ s, source, warehouse, prior, voucherNo }: {
  s: S; source: Position; warehouse?: RecordRow; prior?: RecordRow; voucherNo: string;
}) {
  const lot = source.lot;
  const row = source.row;
  const unit = lot.unit_name ?? "";
  const entries = [
    [t(s, "bill"), voucherNo],
    [t(s, "warehouse"), warehouse?.warehouse_name ?? row.warehouse_name],
    [t(s, "account"), warehouse?.account_no],
    [t(s, "country"), warehouse?.country_name],
    [t(s, "mainBranch"), warehouse?.main_branch_name],
    [t(s, "cityBranch"), warehouse?.city_branch_name],
    [t(s, "transfer"), prior?.transfer_no],
    [t(s, "original"), `${fmt(lot.qty_purchased)} ${unit}`.trim()],
    [t(s, "available"), `${fmt(row.qty)} ${unit}`.trim()],
    [t(s, "gross"), fmt(lot.gross_weight_kg)],
    [t(s, "net"), fmt(lot.net_weight_kg)],
    [t(s, "date"), when(s, prior?.created_at)],
    [t(s, "by"), prior?.created_by_name],
  ];
  return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {entries.map(([label, value]) => <div className="min-w-0 rounded-lg bg-slate-100/70 p-2 dark:bg-slate-800" key={label}>
      <dt className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</dt>
      <dd className="break-words text-sm font-bold">{show(value)}</dd>
    </div>)}
  </dl>;
}

export function WarehouseTransferPanel({ s, data, purchaseId, voucherNo, openAdvanced, write, onDone, onReload, refreshing, warehouseEntry }: {
  s: S; data: RecordRow; purchaseId: string; voucherNo: string;
  openAdvanced?: (source: Position) => void;
  warehouseEntry?: WarehouseEntrySource;
  write: WarehouseWrite; onDone: (text: string) => Promise<void>; onReload?: () => Promise<void>; refreshing?: boolean;
}) {
  const [sourceKey, setSourceKey] = useState("");
  const [operation, setOperation] = useState<Operation | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [initializeError, setInitializeError] = useState("");
  const initializeLock = useRef(false);
  const options = availableWarehouseSources(data.lots ?? []).filter(({ lot, row }) =>
    !warehouseEntry || (lot.id === warehouseEntry.lotId.toLowerCase() && row.warehouse_id === warehouseEntry.warehouseId.toLowerCase()));
  // The shortcut is never allowed to substitute another lot or another warehouse.
  // Multiple positive racks within that exact lot/warehouse require explicit selection.
  // A single positive, authoritative position needs no guess. Multiple positions
  // always require the operator to distinguish lots and warehouse/rack balances.
  const source = options.find(p => p.key === sourceKey) ?? (!sourceKey && options.length === 1 ? options[0] : undefined);
  const alreadyPlaced = !!source?.row.warehouse_id;
  const assigned = source && (data.warehouses ?? []).find((w: RecordRow) => w.id === source.row.warehouse_id);
  const previous = source && previousTransferAtPosition(source, data.transfers ?? []);
  const canCorrect = data.canApproveWarehouseCorrections === true;
  const posted = data.purchase?.status === "posted" && !data.notPosted;
  const canOperate = data.canReceiveWarehouseTransfers === true;
  const canInitialize = !warehouseEntry && posted && (data.lots ?? []).length === 0 && data.canInitializeWarehouseLots === true;
  async function prepareLots() {
    if (!canInitialize || initializeLock.current) return;
    initializeLock.current = true;
    setInitializing(true);
    setInitializeError("");
    try {
      const result = await write("POST", `/api/erp/purchases/local-purchase/${purchaseId}/goods-transfer`, { action: "initialize_lots" });
      if (!result.ok) { setInitializeError(result.error); return; }
      await onDone(t(s, "initialized"));
    } finally {
      initializeLock.current = false;
      setInitializing(false);
    }
  }
  return <aside className="self-start overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
    <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50 p-3 font-black dark:border-slate-700 dark:bg-slate-800">
      <Warehouse className="h-5 w-5 text-blue-700" />
      <h2>{t(s, "title")}</h2>
    </div>
    <div className="space-y-3 p-3">
      <label className={field}>
        <span>{t(s, "source")}</span>
        <select className={control} value={source?.key ?? ""} onChange={e => setSourceKey(e.target.value)}>
          <option value="">{t(s, "choose")}</option>
          {options.map(({ key, lot, row }) => <option key={key} value={key}>
            {[lot.lot_ref, lot.goods_name, row.warehouse_name ?? row.location_label ?? t(s, "unassigned"), row.rack_bin, `${fmt(row.qty)} ${lot.unit_name ?? ""}`.trim()].filter(Boolean).join(" · ")}
          </option>)}
        </select>
      </label>
      {!posted && <p className="text-sm text-slate-600 dark:text-slate-300">{t(s, "notPosted")}</p>}
      {posted && !options.length && <p className="text-sm text-slate-600 dark:text-slate-300">{warehouseEntry ? warehouseEntryUnavailable(s.lang) : t(s, "noStock")}</p>}
      {posted && !canOperate && <p className="text-sm text-slate-600 dark:text-slate-300">{t(s, "permission")}</p>}
      {canInitialize && <div className="space-y-2 rounded-lg border border-blue-100 p-2 dark:border-slate-700">
        <p className="text-xs text-slate-600 dark:text-slate-300">{t(s, "prepareText")}</p>
        <button type="button" className={secondary} disabled={initializing} onClick={() => void prepareLots()}>
          {initializing && <Loader2 className="h-4 w-4 animate-spin" />}{t(s, "initialize")}
        </button>
        {initializeError && <p role="alert" className="text-sm text-red-700">{initializeError}</p>}
      </div>}
      <button type="button" className={primary + " w-full"} disabled={refreshing || !source || !posted || (!alreadyPlaced && !canOperate)}
        onClick={() => setOperation(alreadyPlaced ? "warning" : "allocate")}>
        <ArrowRightLeft className="h-4 w-4" /> {t(s, "review")}
      </button>
      {!warehouseEntry && openAdvanced && <button type="button" className={secondary + " w-full"}
        disabled={refreshing || !source || !posted || !canOperate} onClick={() => source && openAdvanced(source)}>
        {s.t("open_purpose_picker", "Open Full Purpose Picker")}
      </button>}
    </div>
    {source && operation === "warning" && <Dialog s={s} title={t(s, "warning")} close={() => setOperation(null)}>
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4 shrink-0" /> {t(s, "alertHint")}
      </p>
      <WarehouseSummary s={s} source={source} prior={previous} warehouse={assigned} voucherNo={voucherNo} />
      {!canCorrect && <p className="text-xs text-slate-600 dark:text-slate-300">{t(s, "approval")}</p>}
      {canCorrect && !correctionEligible(source, previous) && <p className="text-xs text-slate-600 dark:text-slate-300">{t(s, "correctionUnavailable")}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondary} onClick={() => setOperation(null)}>{t(s, "cancel")}</button>
        <button type="button" className={secondary} disabled={!canCorrect || !correctionEligible(source, previous)}
          onClick={() => setOperation("correct")}>{t(s, "correct")}</button>
        <button type="button" className={primary} disabled={!canOperate || !canCorrect} onClick={() => setOperation("dispatch")}>{t(s, "dispatch")}</button>
      </div>
    </Dialog>}
    {source && operation && operation !== "warning" && <WarehouseTransferForm
      key={`${source.key}:${operation}`} s={s} source={source} warehouse={assigned} operation={operation}
      previous={previous} canCorrect={canCorrect} warehouses={data.warehouses ?? []} purchaseId={purchaseId}
      voucherNo={voucherNo} write={write} onRefresh={onReload && (async () => {
        setOperation(null);
        setSourceKey("");
        await onReload();
      })} onDone={async message => {
        setOperation(null);
        setSourceKey("");
        await onDone(message);
      }} close={() => setOperation(null)} />}
  </aside>;
}

function WarehouseTransferForm({ s, source, warehouse, previous, canCorrect, warehouses, purchaseId, voucherNo, operation, close, write, onDone, onRefresh }: {
  s: S; source: Position; warehouse?: RecordRow; previous?: RecordRow; canCorrect: boolean; warehouses: RecordRow[];
  purchaseId: string; voucherNo: string; operation: Exclude<Operation, "warning">;
  close: () => void; write: WarehouseWrite; onDone: (text: string) => Promise<void>; onRefresh?: () => Promise<void>;
}) {
  const [dest, setDest] = useState("");
  const [qty, setQty] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [details, setDetails] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const lock = useRef(false);
  const identity = useRef(new Map<string, string>());
  const dispatch = operation === "dispatch";
  const correction = operation === "correct";
  const allowed = warehouses.filter(w => w.id && w.id !== source.row.warehouse_id && w.country_id === source.lot.country_id);
  const q = correction ? Number(previous?.qty) : Number(qty);
  const valid = !stale && allowed.some(w => w.id === dest) && Number.isFinite(q) && q > 0 && q <= Number(source.row.qty)
    && (!dispatch || (!!vehicle.trim() && !!driver.trim() && !!phone.trim() && !!date && !!details.trim()))
    && (!(dispatch || correction) || (canCorrect && notes.trim().length >= 3))
    && (!correction || correctionEligible(source, previous));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const body = {
        lotId: source.lot.id,
        purpose: dispatch ? "dgt_warehouse" : "own_warehouse",
        ...(dispatch ? { warehouseIntent: "dispatch", transport: {
          vehicleNo: vehicle.trim(), driverName: driver.trim(), driverPhone: phone.trim(), dispatchDate: date, details: details.trim(),
        } } : correction ? { warehouseIntent: "correction", previousTransferId: previous?.id } : {}),
        qty: q,
        source: {
          warehouseId: source.row.warehouse_id ?? null,
          label: source.row.location_label ?? "",
          rack: source.row.rack_bin ?? "",
          stockRowId: source.row.id,
          expectedQty: Number(source.row.qty),
        },
        dest: { warehouseId: dest, rack: "" },
        notes: notes.trim(),
      };
      const signature = JSON.stringify(body);
      const key = identity.current.get(signature) ?? (globalThis.crypto?.randomUUID?.() ?? `wh-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      identity.current.set(signature, key);
      const result = await write("POST", `/api/erp/purchases/local-purchase/${purchaseId}/goods-transfer`, { ...body, idempotencyKey: key });
      if (!result.ok) {
        const needsReview = ["WAREHOUSE_SOURCE_CHANGED", "WAREHOUSE_SOURCE_SNAPSHOT_REQUIRED", "WAREHOUSE_POSITION_CHANGED", "ALREADY_TRANSFERRED", "INSUFFICIENT_STOCK"].includes(result.code ?? "");
        setStale(needsReview);
        setError(needsReview ? t(s, "stale") : result.error);
        return;
      }
      await onDone(t(s, dispatch ? "dispatched" : correction ? "corrected" : "allocated"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const title = t(s, dispatch ? "dispatch" : correction ? "correct" : "allocation");
  return <Dialog s={s} title={title} close={() => { if (!lock.current) close(); }}>
    <WarehouseSummary warehouse={warehouse} source={source} s={s} voucherNo={voucherNo} prior={previous} />
    <form className="space-y-4" onSubmit={submit}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
        <label className={field}><span>{t(s, "dest")}</span>
          <select className={control} value={dest} required onChange={e => setDest(e.target.value)}>
            <option value="">{t(s, "choose")}</option>
            {allowed.map(w => <option key={w.id} value={w.id}>
              {[w.warehouse_name, w.account_no].filter(Boolean).join(" · ")}
            </option>)}
          </select>
        </label>
        <label className={field}><span>{t(s, "qty")} · {source.lot.unit_name}</span>
          <input className={control} type="number" inputMode="decimal" min="0.0001" max={Number(source.row.qty)}
            step="0.0001" value={correction ? q : qty} readOnly={correction} required onChange={e => setQty(e.target.value)} />
        </label>
        {dispatch && <>
          <label className={field}><span>{t(s, "vehicle")}</span><input required maxLength={160} className={control} value={vehicle} onChange={e => setVehicle(e.target.value)} /></label>
          <label className={field}><span>{t(s, "driver")}</span><input required maxLength={160} className={control} value={driver} onChange={e => setDriver(e.target.value)} /></label>
          <label className={field}><span>{t(s, "phone")}</span><input required maxLength={60} type="tel" className={control} value={phone} onChange={e => setPhone(e.target.value)} /></label>
          <label className={field}><span>{t(s, "dispatchDate")}</span><input required type="date" className={control} value={date} onChange={e => setDate(e.target.value)} /></label>
          <label className={`${field} sm:col-span-2`}><span>{t(s, "details")}</span><textarea required maxLength={500} className={control} value={details} onChange={e => setDetails(e.target.value)} /></label>
        </>}
        <label className={`${field} sm:col-span-2`}><span>{t(s, dispatch || correction ? "reason" : "notes")}</span>
          <textarea required={dispatch || correction} minLength={dispatch || correction ? 3 : undefined} maxLength={500} className={control}
            value={notes} onChange={e => setNotes(e.target.value)} />
        </label>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className={secondary} type="button" disabled={busy} onClick={close}>{t(s, "cancel")}</button>
        {stale && onRefresh && <button className={primary} type="button" onClick={() => void onRefresh()}>{t(s, "refresh")}</button>}
        <button className={primary} disabled={!valid || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t(s, "confirm")}</button>
      </div>
    </form>
  </Dialog>;
}

export function warehouseTransferIntentLabel(s: S, transfer: RecordRow) {
  if (transfer.transport?.warehouseIntent === "correction") return t(s, "correct");
  if (transfer.transport?.warehouseIntent === "dispatch") return t(s, "dispatch");
  return undefined;
}

export type WarehouseHistoryAction = { method: "receive" | "reverse"; transfer: RecordRow };
export function WarehouseHistoryMenu({ s, transfer, canReverse, canReceive, onOpen }: {
  s: S; transfer: RecordRow; canReverse: boolean; canReceive: boolean; onOpen: (a: WarehouseHistoryAction) => void;
}) {
  const canActuallyReceive = canReceive && transfer.purpose === "dgt_warehouse" && transfer.status === "in_transit" && !!transfer.dest_warehouse_id;
  const canActuallyReverse = canReverse && !!transfer.dest_warehouse_id
    && ((transfer.purpose === "own_warehouse" && ["completed", "received"].includes(transfer.status))
      || (transfer.purpose === "dgt_warehouse" && transfer.status === "in_transit"));
  if (!canActuallyReceive && !canActuallyReverse) return <span>—</span>;
  return <details className="inline-block text-start">
    <summary aria-label={t(s, "actions")} className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-md hover:bg-slate-100 focus-visible:outline-blue-700 dark:hover:bg-slate-800">
      <MoreHorizontal className="h-5 w-5" />
    </summary>
    <div className="flex flex-wrap gap-1">
      {canActuallyReceive && <button type="button" className={secondary} onClick={() => onOpen({ method: "receive", transfer })}>{t(s, "receipt")}</button>}
      {canActuallyReverse && <button type="button" className={secondary} onClick={() => onOpen({ method: "reverse", transfer })}>{t(s, "reverse")}</button>}
    </div>
  </details>;
}

export function WarehouseHistoryDialog({ s, action, voucherNo, write, close, onDone }: {
  s: S; action: WarehouseHistoryAction; voucherNo: string; write: WarehouseWrite;
  close: () => void; onDone: (text: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [rack, setRack] = useState("");
  const [consent, setConsent] = useState(false);
  const [unloadingDate, setUnloadingDate] = useState("");
  const [receivedDate, setReceivedDate] = useState("");
  const [unloadingDetails, setUnloadingDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const reverse = action.method === "reverse";
  const transfer = action.transfer;
  const dispatchDay = transfer.transport?.dispatchDate;
  const requiresSourceRecovery = reverse && transfer.status === "in_transit";
  const valid = reverse ? reason.trim().length >= 3 && (!requiresSourceRecovery || consent) : consent && !!unloadingDate && !!receivedDate
    && receivedDate >= unloadingDate && (!dispatchDay || unloadingDate >= dispatchDay) && unloadingDetails.trim().length > 0;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await write("POST", `/api/erp/goods-transfers/${transfer.id}`, reverse
        ? { action: "reverse_warehouse", reason: reason.trim(), ...(requiresSourceRecovery ? { stockAtSourceConfirmed: consent } : {}) } : {
          action: "receive", rack: rack.trim(),
          unloading: { receivedDate, unloadingDate, details: unloadingDetails.trim() },
        });
      if (!response.ok) { setError(response.code === "TRANSFER_ALREADY_REVERSED" ? t(s, "alreadyReversed") : response.error); return; }
      await onDone(t(s, reverse ? "reversed" : "received"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <Dialog s={s} title={t(s, reverse ? "reverse" : "receipt")} close={() => { if (!lock.current) close(); }}>
    <p className="text-sm font-semibold">{[voucherNo, transfer.transfer_no, transfer.dest_warehouse_name, fmt(transfer.qty)].filter(Boolean).join(" · ")}</p>
    {reverse && <p className="text-sm">{t(s, "reverseText")}</p>}
    <form onSubmit={submit} className="space-y-4">
      <fieldset className="space-y-3" disabled={busy}>
        {reverse ? <>
          <label className={field}><span>{t(s, "reason")}</span>
            <textarea required minLength={3} maxLength={500} className={control} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          {requiresSourceRecovery && <label className="flex min-h-11 items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
            <span>{t(s, "sourceRecovery")}</span>
          </label>}
        </> : <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}><span>{t(s, "unloadingDate")}</span>
              <input className={control} type="date" required min={dispatchDay || undefined} value={unloadingDate} onChange={e => setUnloadingDate(e.target.value)} />
            </label>
            <label className={field}><span>{t(s, "receivedDate")}</span>
              <input className={control} type="date" required min={unloadingDate || undefined} value={receivedDate} onChange={e => setReceivedDate(e.target.value)} />
            </label>
          </div>
          <label className={field}><span>{t(s, "unloadingDetails")}</span>
            <textarea className={control} required maxLength={500} value={unloadingDetails} onChange={e => setUnloadingDetails(e.target.value)} />
          </label>
          <label className={field}><span>{t(s, "rack")}</span>
            <input className={control} value={rack} maxLength={80} onChange={e => setRack(e.target.value)} />
          </label>
          <label className="flex min-h-11 items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
            <span>{t(s, "receivedCheck")}</span>
          </label>
        </>}
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button className={secondary} type="button" disabled={busy} onClick={close}>{t(s, "cancel")}</button>
        <button className={primary} disabled={!valid || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t(s, "confirm")}</button>
      </div>
    </form>
  </Dialog>;
}
