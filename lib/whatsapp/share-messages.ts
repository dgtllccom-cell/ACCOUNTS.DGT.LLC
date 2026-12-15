/**
 * Text that the ERP puts into a WhatsApp message. Every line is written in the language the viewer has chosen
 * (English, Urdu, Arabic, Persian, Pashto), so a Pashto screen sends a Pashto message.
 */
export type ShareLang = "en" | "ur" | "ar" | "fa" | "ps";

const LANGS: ShareLang[] = ["en", "ur", "ar", "fa", "ps"];

/** English | Urdu | Arabic | Persian | Pashto */
const WORDS: Record<string, [string, string, string, string, string]> = {
  report: ["Report", "رپورٹ", "تقرير", "گزارش", "راپور"],
  scope: ["Scope", "دائرہ", "النطاق", "محدوده", "ساحه"],
  generated: ["Generated", "تیار کردہ", "تاريخ الإنشاء", "تاریخ تولید", "جوړ شوی"],
  records: ["Records", "ریکارڈ", "السجلات", "رکوردها", "ریکارډونه"],
  transactions: ["Transactions", "لین دین", "المعاملات", "تراکنش‌ها", "معاملې"],
  rows: ["rows", "قطاریں", "صفوف", "ردیف", "کرښې"],
  officialDocument: ["Official ERP Document", "سرکاری ERP دستاویز", "مستند ERP رسمي", "سند رسمی ERP", "رسمي ERP سند"],
  attachPdf: [
    "Please find the downloaded PDF statement / profile attached above.",
    "ڈاؤن لوڈ کیا گیا PDF گوشوارہ / پروفائل اوپر منسلک ہے۔",
    "تجدون كشف / ملف PDF الذي تم تنزيله مرفقاً أعلاه.",
    "صورت‌حساب / پرونده PDF دانلودشده در بالا پیوست است.",
    "ډاونلوډ شوی PDF بیان / پروفایل پورته ضمیمه دی.",
  ],
  generatedVia: ["Generated via Digital Dock ERP.", "Digital Dock ERP کے ذریعے تیار کردہ۔", "تم الإنشاء عبر Digital Dock ERP.", "تولیدشده با Digital Dock ERP.", "د Digital Dock ERP له لارې جوړ شوی."],
  accountProfile: ["Account Profile", "کھاتے کا پروفائل", "ملف الحساب", "پروفایل حساب", "د حساب پروفایل"],
  userProfile: ["User Profile", "صارف کا پروفائل", "ملف المستخدم", "پروفایل کاربر", "د کارن پروفایل"],
  userJournalReport: ["User Journal Report", "صارف روزنامچہ رپورٹ", "تقرير يومية المستخدمين", "گزارش روزنامچه کاربران", "د کارنانو د روزنامچې راپور"],
  completedBillTitle: ["COMPLETED PURCHASE BILL ARCHIVE", "مکمل خرید بلوں کا ریکارڈ", "أرشيف فواتير الشراء المكتملة", "بایگانی صورتحساب‌های خرید تکمیل‌شده", "د بشپړو شویو پېر بلونو آرشیف"],
  billNo: ["Bill No", "بل نمبر", "رقم الفاتورة", "شماره صورتحساب", "د بل شمېره"],
  manualBill: ["Manual Bill", "دستی بل", "فاتورة يدوية", "صورتحساب دستی", "لاسي بل"],
  supplier: ["Supplier", "سپلائر", "المورد", "تأمین‌کننده", "عرضه کوونکی"],
  blNo: ["BL No", "بی ایل نمبر", "رقم البوليصة", "شماره بارنامه", "د بارنامې شمېره"],
  contractQty: ["Contract Qty", "معاہدہ مقدار", "كمية العقد", "مقدار قرارداد", "د تړون مقدار"],
  loadedQty: ["Loaded Qty", "لوڈ شدہ مقدار", "الكمية المحملة", "مقدار بارگیری‌شده", "بار شوی مقدار"],
  purchaseAmount: ["Purchase Amount", "خرید رقم", "مبلغ الشراء", "مبلغ خرید", "د پېر اندازه"],
  totalPaid: ["Total Paid", "کل ادا شدہ", "إجمالي المدفوع", "کل پرداخت‌شده", "ټول ورکړل شوی"],
  remainingBalance: ["Remaining Balance", "باقی بقایا", "الرصيد المتبقي", "مانده باقیمانده", "پاتې پیسې"],
  fullyPaid: ["FULLY PAID", "مکمل ادا", "مدفوع بالكامل", "کاملاً پرداخت‌شده", "بشپړ ورکړل شوی"],
  completedDate: ["Completed Date", "تکمیل کی تاریخ", "تاريخ الإكمال", "تاریخ تکمیل", "د بشپړېدو نېټه"],
  completedBy: ["Completed By", "مکمل کرنے والا", "أكمله", "تکمیل‌کننده", "بشپړوونکی"],
  profileCertificate: ["OFFICIAL CUSTOMER PROFILE CERTIFICATE", "سرکاری گاہک پروفائل سرٹیفکیٹ", "شهادة ملف العميل الرسمية", "گواهی رسمی پروفایل مشتری", "د پیرودونکي رسمي پروفایل سند"],
  accountCode: ["Account Code", "کھاتہ کوڈ", "رمز الحساب", "کد حساب", "د حساب کوډ"],
  fullName: ["Full Name", "پورا نام", "الاسم الكامل", "نام کامل", "بشپړ نوم"],
  owner: ["Owner", "مالک", "المالك", "مالک", "مالک"],
  branch: ["Branch", "برانچ", "الفرع", "شعبه", "څانګه"],
  country: ["Country", "ملک", "الدولة", "کشور", "هېواد"],
  status: ["Status", "حالت", "الحالة", "وضعیت", "حالت"],
  balance: ["Balance", "بقایا", "الرصيد", "مانده", "پاتې"],
  link: ["Link", "لنک", "الرابط", "پیوند", "لینک"],
  loginId: ["Login ID", "لاگ ان آئی ڈی", "معرف الدخول", "شناسه ورود", "د ننوتلو پېژند"],
  userName: ["User Name", "صارف کا نام", "اسم المستخدم", "نام کاربر", "د کارن نوم"],
  accountName: ["Account Name", "کھاتے کا نام", "اسم الحساب", "نام حساب", "د حساب نوم"],
  now: ["Now", "ابھی", "الآن", "اکنون", "اوس"],
};

const LOCALE: Record<ShareLang, string> = { en: "en-GB", ur: "ur-PK", ar: "ar", fa: "fa-IR", ps: "ps-AF" };

export function shareLang(value: string | null | undefined): ShareLang {
  return (LANGS as string[]).includes(String(value)) ? (value as ShareLang) : "en";
}

export function shareWord(lang: string, key: keyof typeof WORDS | string): string {
  const row = WORDS[key];
  if (!row) return key;
  return row[LANGS.indexOf(shareLang(lang))];
}

/** Date and time in the viewer's language, always with Western digits so numbers match the rest of the message. */
export function shareStamp(lang: string, value?: string | number | Date | null): string {
  const l = shareLang(lang);
  if (value === null || value === undefined || value === "") return shareWord(l, "now");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return date.toLocaleString(`${LOCALE[l]}-u-ca-gregory-nu-latn`, { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  }
}

const W = shareWord;

export function reportShareMessage(lang: string, input: { title: string; scope?: string | null; generatedAt?: string | number | Date | null; records: number }): string {
  const l = shareLang(lang);
  return [
    `*${input.title}*`,
    input.scope ? `📊 ${W(l, "scope")}: ${input.scope}` : "",
    `📅 ${W(l, "generated")}: ${shareStamp(l, input.generatedAt)}`,
    `💡 ${W(l, "records")}: ${input.records}`,
  ].filter(Boolean).join("\n");
}

export function simpleReportShareMessage(lang: string, input: { title: string; transactions: number; generatedAt?: string | number | Date | null }): string {
  const l = shareLang(lang);
  return [`${W(l, "report")}: ${input.title}`, `${W(l, "transactions")}: ${input.transactions}`, `${W(l, "generated")}: ${shareStamp(l, input.generatedAt ?? new Date())}`].join("\n");
}

export function documentShareMessage(lang: string, input: { title: string }): string {
  const l = shareLang(lang);
  return `${W(l, "officialDocument")}: ${input.title}\n\n${W(l, "attachPdf")}\n${W(l, "generatedVia")}`;
}

export function profileShareMessage(lang: string, input: { kind: "account" | "user"; name: string; code: string }): string {
  const l = shareLang(lang);
  return `${W(l, input.kind === "account" ? "accountProfile" : "userProfile")}: ${input.name} (${input.code})`;
}

export function userJournalShareMessage(lang: string, input: { rows: number }): string {
  const l = shareLang(lang);
  return `${W(l, "userJournalReport")} - ${input.rows} ${W(l, "rows")}`;
}

export function completedBillShareMessage(
  lang: string,
  d: { billNo: string; manualBillNo: string; supplier: string; blNumbers: string; contractQty: string; loadedQty: string; unit: string; purchaseAmount: string; totalPaid: string; currency: string; completedAt: string; completedBy: string },
): string {
  const l = shareLang(lang);
  return [
    `*${W(l, "completedBillTitle")}*`,
    "------------------------------------",
    `${W(l, "billNo")}: ${d.billNo}`,
    `${W(l, "manualBill")}: ${d.manualBillNo}`,
    `${W(l, "supplier")}: ${d.supplier}`,
    `${W(l, "blNo")}: ${d.blNumbers}`,
    `${W(l, "contractQty")}: ${d.contractQty} ${d.unit}`,
    `${W(l, "loadedQty")}: ${d.loadedQty} ${d.unit}`,
    `${W(l, "purchaseAmount")}: ${d.purchaseAmount}`,
    `${W(l, "totalPaid")}: ${d.totalPaid} ${d.currency}`,
    `${W(l, "remainingBalance")}: 0.00 ${d.currency} (${W(l, "fullyPaid")})`,
    `${W(l, "completedDate")}: ${d.completedAt}`,
    `${W(l, "completedBy")}: ${d.completedBy}`,
  ].join("\n");
}

export function profileCertificateShareMessage(
  lang: string,
  d: { accountCode: string; accountName: string; owner: string; branchName: string; branchCode: string; countryName: string; status: string; balance: string; currency: string; link: string },
): string {
  const l = shareLang(lang);
  return [
    `*${W(l, "profileCertificate")}*`,
    "----------------------------------------",
    `*${W(l, "accountCode")}:* ${d.accountCode}`,
    `*${W(l, "fullName")}:* ${d.accountName}`,
    `*${W(l, "owner")}:* ${d.owner}`,
    `*${W(l, "branch")}:* ${d.branchName} (${d.branchCode})`,
    `*${W(l, "country")}:* ${d.countryName}`,
    `*${W(l, "status")}:* ${d.status}`,
    `*${W(l, "balance")}:* ${d.balance} ${d.currency}`,
    "",
    `*${W(l, "link")}:* ${d.link}`,
  ].join("\n");
}

/** Every builder, so a test can prove each one answers in all five languages. */
export const SHARE_LANGS = LANGS;
