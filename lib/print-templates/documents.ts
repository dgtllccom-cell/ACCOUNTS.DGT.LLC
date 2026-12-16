import type { PrintColumn, PrintFamily, PrintLang, PrintOrientation } from "./types";
import { pick5, printWord, type PrintWordKey, type Words5 } from "@/lib/i18n/print-documents";

export const PRINT_CATEGORIES = {
  sales: ["Sales", "فروخت", "المبيعات", "فروش", "پلور"],
  purchase: ["Purchase", "خرید", "المشتريات", "خرید", "پېر"],
  shipping: ["Shipping and customs", "شپنگ اور کسٹم", "الشحن والجمارك", "حمل و گمرک", "بار وړنه او ګمرک"],
  accounts: ["Accounts", "اکاؤنٹس", "الحسابات", "حسابداری", "حسابونه"],
  stock: ["Stock", "اسٹاک", "المخزون", "انبار", "ګدام"],
  letters: ["Letters and contracts", "خطوط اور معاہدے", "الرسائل والعقود", "نامه‌ها و قراردادها", "لیکونه او تړونونه"],
  staff: ["Staff", "عملہ", "الموظفون", "کارکنان", "کارکوونکي"],
  labels: ["Labels, cards and receipts", "لیبل، کارڈ اور رسید", "الملصقات والبطاقات والإيصالات", "برچسب، کارت و رسید", "لېبل، کارت او رسید"],
} as const satisfies Record<string, Words5>;
export type PrintCategory = keyof typeof PRINT_CATEGORIES;

type ColumnKey = PrintWordKey;
const NUMERIC = new Set<ColumnKey>(["qty", "price", "amount", "cartons", "net_weight", "gross_weight", "volume", "ordered", "received", "difference", "debit", "credit", "balance", "opening", "closing", "stock_in", "stock_out", "earnings", "deductions"]);
const WIDTH: Partial<Record<ColumnKey, number>> = { sn: 7, description: 30, goods: 24, date: 11, code: 11 };

const C = {
  goods: ["sn", "description", "qty", "unit", "price", "amount"],
  customs: ["sn", "description", "hs_code", "origin", "qty", "price", "amount"],
  packing: ["sn", "description", "cartons", "qty", "net_weight", "gross_weight", "volume"],
  delivery: ["sn", "description", "lot", "qty", "unit", "remarks"],
  receiving: ["sn", "description", "ordered", "received", "difference", "remarks"],
  cargo: ["container", "seal", "description", "cartons", "gross_weight", "volume"],
  ledger: ["date", "reference", "description", "debit", "credit", "balance"],
  trial: ["code", "account", "opening", "debit", "credit", "closing"],
  stock: ["code", "goods", "lot", "opening", "stock_in", "stock_out", "balance"],
  loading: ["sn", "date", "truck", "driver", "container", "goods", "qty", "gross_weight", "destination", "status"],
  register: ["sn", "date", "number", "customer", "goods", "qty", "amount", "paid", "balance", "status"],
  payslip: ["description", "earnings", "deductions"],
  attendance: ["sn", "date", "employee", "department", "check_in", "check_out", "status"],
  employees: ["sn", "employee", "designation", "department", "nationality", "joining_date", "status"],
  till: ["description", "qty", "amount"],
  none: [],
} as const satisfies Record<string, readonly ColumnKey[]>;

export type PrintDocumentKind = {
  id: string;
  category: PrintCategory;
  family: PrintFamily;
  title: Words5;
  paper: string;
  orientation: PrintOrientation;
  columns: readonly ColumnKey[];
  parties: readonly PrintWordKey[];
  fields: readonly PrintWordKey[];
  signatures: readonly PrintWordKey[];
  design?: string;
};

type Extra = Partial<Pick<PrintDocumentKind, "paper" | "orientation" | "parties" | "fields" | "signatures" | "design">>;
const kind = (category: PrintCategory, family: PrintFamily, id: string, title: Words5, columns: keyof typeof C = "none", extra: Extra = {}): PrintDocumentKind => ({
  id, category, family, title, columns: C[columns], paper: "a4", orientation: "portrait", parties: [], fields: [], signatures: ["authorised"], ...extra,
});

const SHIP = ["vessel", "port_loading", "port_discharge", "origin"] as const;
const THREE = ["prepared_by", "checked_by", "approved_by"] as const;

export const PRINT_DOCUMENTS: readonly PrintDocumentKind[] = [
  // Sales
  kind("sales", "trade", "tax-invoice", ["Tax invoice", "ٹیکس انوائس", "فاتورة ضريبية", "فاکتور مالیاتی", "مالیاتي بل"], "goods", { parties: ["customer"], fields: ["due_date", "reference", "payment_method"] }),
  kind("sales", "trade", "sales-invoice", ["Sales invoice", "فروخت کا بل", "فاتورة مبيعات", "فاکتور فروش", "د پلور بل"], "goods", { parties: ["customer"], fields: ["due_date", "reference"] }),
  kind("sales", "trade", "commercial-invoice", ["Commercial invoice", "تجارتی انوائس", "فاتورة تجارية", "فاکتور تجاری", "سوداګریز بل"], "customs", { parties: ["shipper", "consignee"], fields: [...SHIP, "incoterm"] }),
  kind("sales", "trade", "proforma-invoice", ["Proforma invoice", "پروفارما انوائس", "فاتورة أولية", "پیش‌فاکتور", "پروفارما بل"], "goods", { parties: ["customer"], fields: ["valid_until", "incoterm"] }),
  kind("sales", "trade", "quotation", ["Quotation", "کوٹیشن", "عرض سعر", "پیشنهاد قیمت", "د بیې وړاندیز"], "goods", { parties: ["customer"], fields: ["valid_until", "reference"] }),
  kind("sales", "trade", "sales-order", ["Sales order", "فروخت کا آرڈر", "أمر بيع", "سفارش فروش", "د پلور امر"], "goods", { parties: ["customer"], fields: ["reference", "destination"] }),
  kind("sales", "trade", "credit-note", ["Credit note", "کریڈٹ نوٹ", "إشعار دائن", "یادداشت بستانکار", "کرېډېټ نوټ"], "goods", { parties: ["customer"], fields: ["reference"] }),
  kind("sales", "trade", "sales-return", ["Sales return", "فروخت کی واپسی", "مرتجع مبيعات", "برگشت از فروش", "د پلور بېرته راګرځول"], "goods", { parties: ["customer"], fields: ["reference"] }),
  kind("sales", "report", "sales-register", ["Sales register", "فروخت رجسٹر", "سجل المبيعات", "دفتر فروش", "د پلور راجستر"], "register", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  // Purchase
  kind("purchase", "trade", "purchase-order", ["Purchase order", "خرید کا آرڈر", "أمر شراء", "سفارش خرید", "د پېر امر"], "goods", { parties: ["supplier"], fields: ["reference", "incoterm", "destination"], signatures: ["prepared_by", "approved_by"] }),
  kind("purchase", "trade", "purchase-bill", ["Purchase bill", "خرید کا بل", "فاتورة مشتريات", "فاکتور خرید", "د پېر بل"], "goods", { parties: ["supplier"], fields: ["due_date", "reference"] }),
  kind("purchase", "trade", "request-for-quotation", ["Request for quotation", "ریٹ کی درخواست", "طلب عرض سعر", "درخواست قیمت", "د بیې غوښتنه"], "delivery", { parties: ["supplier"], fields: ["valid_until"] }),
  kind("purchase", "trade", "goods-received-note", ["Goods received note", "مال وصولی نوٹ", "سند استلام بضاعة", "رسید کالا", "د مال ترلاسه کولو سند"], "receiving", { parties: ["supplier"], fields: ["reference", "truck"], signatures: ["received_by", "checked_by"] }),
  kind("purchase", "trade", "debit-note", ["Debit note", "ڈیبٹ نوٹ", "إشعار مدين", "یادداشت بدهکار", "ډېبېټ نوټ"], "goods", { parties: ["supplier"], fields: ["reference"] }),
  kind("purchase", "report", "purchase-register", ["Purchase register", "خرید رجسٹر", "سجل المشتريات", "دفتر خرید", "د پېر راجستر"], "register", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  // Shipping
  kind("shipping", "trade", "packing-list", ["Packing list", "پیکنگ لسٹ", "قائمة التعبئة", "لیست بسته‌بندی", "د بسته بندۍ لړلیک"], "packing", { parties: ["shipper", "consignee"], fields: [...SHIP] }),
  kind("shipping", "trade", "delivery-note", ["Delivery note", "ڈیلیوری نوٹ", "إشعار تسليم", "حواله تحویل", "د سپارلو سند"], "delivery", { parties: ["customer"], fields: ["truck", "driver", "destination"], signatures: ["prepared_by", "received_by"] }),
  kind("shipping", "trade", "bill-of-lading-draft", ["Bill of lading (draft)", "بل آف لیڈنگ (ڈرافٹ)", "بوليصة شحن (مسودة)", "بارنامه (پیش‌نویس)", "بارنامه (مسوده)"], "cargo", { parties: ["shipper", "consignee", "notify"], fields: [...SHIP], design: "boxed" }),
  kind("shipping", "trade", "truck-waybill", ["Truck waybill", "ٹرک بلٹی", "بوليصة شحن بري", "بارنامه جاده‌ای", "د لارۍ بارنامه"], "cargo", { parties: ["shipper", "consignee"], fields: ["truck", "driver", "destination"], design: "boxed" }),
  kind("shipping", "trade", "cargo-manifest", ["Cargo manifest", "کارگو مینی فیسٹ", "بيان الحمولة", "مانیفست بار", "د بار مانیفست"], "cargo", { orientation: "landscape", fields: [...SHIP] }),
  kind("shipping", "trade", "certificate-of-origin", ["Certificate of origin (application)", "سرٹیفکیٹ آف اوریجن (درخواست)", "شهادة منشأ (طلب)", "گواهی مبدأ (درخواست)", "د اصل سند (غوښتنه)"], "customs", { parties: ["shipper", "consignee"], fields: [...SHIP], design: "boxed" }),
  kind("shipping", "report", "loading-report", ["Loading report", "لوڈنگ رپورٹ", "تقرير التحميل", "گزارش بارگیری", "د بارولو راپور"], "loading", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("shipping", "form", "gate-pass", ["Gate pass", "گیٹ پاس", "تصريح خروج", "برگه خروج", "د دروازې پاس"], "delivery", { paper: "a5", orientation: "landscape", fields: ["truck", "driver", "destination", "reference"], signatures: ["prepared_by", "approved_by"] }),
  // Accounts
  kind("accounts", "voucher", "receipt-voucher", ["Receipt voucher", "وصولی واؤچر", "سند قبض", "رسید دریافت", "د ترلاسه کولو سند"], "none", { paper: "a5", orientation: "landscape", parties: ["received_from"], fields: ["payment_method", "purpose"], signatures: ["prepared_by", "received_by"] }),
  kind("accounts", "voucher", "payment-voucher", ["Payment voucher", "ادائیگی واؤچر", "سند صرف", "سند پرداخت", "د تادیې سند"], "none", { paper: "a5", orientation: "landscape", parties: ["paid_to"], fields: ["payment_method", "purpose"], signatures: ["prepared_by", "approved_by", "received_by"] }),
  kind("accounts", "report", "journal-voucher", ["Journal voucher", "جرنل واؤچر", "قيد يومية", "سند روزنامه", "د ورځپاڼې سند"], "trial", { fields: ["reference"], signatures: THREE }),
  kind("accounts", "report", "account-ledger", ["Account ledger", "کھاتہ لیجر", "كشف حساب", "دفتر حساب", "د حساب لېجر"], "ledger", { fields: ["account", "period"] }),
  kind("accounts", "report", "cash-book", ["Cash book (Roznamcha)", "روزنامچہ", "دفتر النقدية", "روزنامچه", "روزنامچه"], "ledger", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("accounts", "report", "trial-balance", ["Trial balance", "ٹرائل بیلنس", "ميزان المراجعة", "تراز آزمایشی", "آزمایښتي بیلانس"], "trial", { fields: ["period"], signatures: THREE }),
  kind("accounts", "letter", "payment-reminder", ["Payment reminder", "ادائیگی کی یاد دہانی", "تذكير بالدفع", "یادآوری پرداخت", "د تادیې یادونه"], "none", { parties: ["to"] }),
  // Stock
  kind("stock", "report", "stock-register", ["Stock register", "اسٹاک رجسٹر", "سجل المخزون", "دفتر انبار", "د ګدام راجستر"], "stock", { orientation: "landscape", fields: ["period"], signatures: THREE }),
  kind("stock", "trade", "stock-transfer", ["Stock transfer note", "اسٹاک منتقلی نوٹ", "سند تحويل مخزون", "حواله انتقال انبار", "د مال د لېږد سند"], "delivery", { parties: ["from", "to"], fields: ["truck", "reference"], signatures: ["prepared_by", "received_by"] }),
  kind("stock", "report", "stock-count", ["Stock count sheet", "اسٹاک گنتی شیٹ", "ورقة جرد المخزون", "برگه شمارش انبار", "د مال د شمېر پاڼه"], "receiving", { fields: ["period"], signatures: ["prepared_by", "checked_by"] }),
  // Letters and contracts
  kind("letters", "letter", "business-letter", ["Business letter", "کاروباری خط", "رسالة تجارية", "نامه تجاری", "سوداګریز لیک"], "none", { parties: ["to"] }),
  kind("letters", "letter", "supply-contract", ["Supply contract", "سپلائی معاہدہ", "عقد توريد", "قرارداد تأمین", "د اکمالاتو تړون"], "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "second_party", "witness"], design: "classic" }),
  kind("letters", "letter", "agreement", ["Agreement", "معاہدہ", "اتفاقية", "توافق‌نامه", "هوکړه‌لیک"], "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "second_party", "witness"], design: "classic" }),
  kind("letters", "letter", "power-of-attorney", ["Power of attorney (draft)", "مختار نامہ (ڈرافٹ)", "توكيل (مسودة)", "وکالت‌نامه (پیش‌نویس)", "وکالت لیک (مسوده)"], "none", { parties: ["first_party", "second_party"], signatures: ["first_party", "witness"], design: "elegant" }),
  kind("letters", "letter", "no-objection", ["No objection certificate", "این او سی", "شهادة عدم ممانعة", "گواهی عدم اعتراض", "د نه اعتراض سند"], "none", { parties: ["to"] }),
  kind("letters", "certificate", "appreciation", ["Certificate of appreciation", "تعریفی سند", "شهادة تقدير", "تقدیرنامه", "د ستاینې سند"], "none", { orientation: "landscape", design: "elegant" }),
  // Staff
  kind("staff", "form", "payslip", ["Payslip", "تنخواہ کی پرچی", "قسيمة راتب", "فیش حقوقی", "د معاش پاڼه"], "payslip", { paper: "a5", orientation: "landscape", fields: ["employee", "designation", "department", "period"], signatures: ["prepared_by", "received_by"] }),
  kind("staff", "letter", "offer-letter", ["Offer letter", "ملازمت کی پیشکش", "عرض عمل", "پیشنهاد کار", "د کار وړاندیز"], "none", { parties: ["to"], signatures: ["authorised", "employee"] }),
  kind("staff", "letter", "salary-certificate", ["Salary certificate", "تنخواہ کا سرٹیفکیٹ", "شهادة راتب", "گواهی حقوق", "د معاش سند"], "none", { parties: ["to"] }),
  kind("staff", "letter", "experience-certificate", ["Experience certificate", "تجربے کا سرٹیفکیٹ", "شهادة خبرة", "گواهی سابقه کار", "د تجربې سند"], "none"),
  kind("staff", "form", "leave-form", ["Leave application", "چھٹی کی درخواست", "طلب إجازة", "درخواست مرخصی", "د رخصتۍ غوښتنه"], "none", { fields: ["employee", "designation", "department", "from", "to", "purpose", "phone", "remarks"], signatures: ["employee", "approved_by"], design: "boxed" }),
  kind("staff", "report", "attendance", ["Attendance report", "حاضری رپورٹ", "تقرير الحضور", "گزارش حضور", "د حاضرۍ راپور"], "attendance", { fields: ["period"], signatures: THREE }),
  kind("staff", "report", "employee-list", ["Employee list", "ملازمین کی فہرست", "قائمة الموظفين", "فهرست کارکنان", "د کارکوونکو لړلیک"], "employees", { orientation: "landscape" }),
  // Labels, cards, receipts
  kind("labels", "label", "product-label", ["Product label", "مال کا لیبل", "ملصق منتج", "برچسب کالا", "د مال لېبل"], "none", { fields: ["goods", "lot", "net_weight"], signatures: [] }),
  kind("labels", "label", "carton-label", ["Carton label", "کارٹن لیبل", "ملصق كرتون", "برچسب کارتن", "د کارتن لېبل"], "none", { paper: "label-100x150", fields: ["goods", "lot", "cartons", "gross_weight", "origin"], signatures: [] }),
  kind("labels", "label", "shipping-label", ["Shipping label", "شپنگ لیبل", "ملصق شحن", "برچسب ارسال", "د لېږد لېبل"], "none", { paper: "label-100x150", parties: ["from", "to"], fields: ["reference", "gross_weight"], signatures: [] }),
  kind("labels", "receipt", "till-receipt", ["Receipt", "رسید", "إيصال", "رسید", "رسید"], "till", { paper: "roll-80", signatures: [], fields: ["payment_method"] }),
  kind("labels", "card", "employee-card", ["Employee card", "ملازم کارڈ", "بطاقة موظف", "کارت کارمند", "د کارکوونکي کارت"], "none", { paper: "card", fields: ["name", "designation", "id_number"], signatures: [], design: "dgt-gold" }),
  kind("labels", "card", "business-card", ["Business card", "وزیٹنگ کارڈ", "بطاقة عمل", "کارت ویزیت", "د کاروبار کارت"], "none", { paper: "card", orientation: "landscape", fields: ["name", "designation", "phone"], signatures: [], design: "dgt-gold" }),
  kind("labels", "label", "envelope", ["Envelope", "لفافہ", "ظرف", "پاکت نامه", "لفافه"], "none", { paper: "dl", orientation: "landscape", parties: ["from", "to"], signatures: [], design: "minimal" }),
];

export function findDocumentKind(id: string): PrintDocumentKind {
  return PRINT_DOCUMENTS.find((d) => d.id === id) ?? PRINT_DOCUMENTS[0];
}

export const documentTitle = (k: PrintDocumentKind, lang: PrintLang) => pick5(k.title, lang);

export function columnsFor(k: PrintDocumentKind, lang: PrintLang): PrintColumn[] {
  return k.columns.map((key) => ({ key, label: printWord(key, lang), align: key === "sn" ? "center" : NUMERIC.has(key) ? "end" : "start", width: WIDTH[key] ?? 12 }));
}
