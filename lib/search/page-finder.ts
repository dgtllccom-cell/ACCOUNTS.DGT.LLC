/**
 * Finds ERP pages (forms, entries, reports) from words typed in any of the five languages or in Roman Urdu.
 * Used by the top-bar search and the assistant. The caller passes only the pages this login may open,
 * so nothing found here can be outside the user's menu.
 */
export type FinderPage = {
  href: string;
  /** English menu label */
  label: string;
  /** label in the viewer's language */
  title: string;
  /** English names of the menu groups above the page */
  section: string;
  /** the page's name in all five languages, so it is found whichever language is typed */
  names?: string[];
};

/** One spelling for letters that Arabic, Persian, Pashto and Urdu keyboards type differently. */
export const normalizeText = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200C\u200F\u200E]/g, " ")
    .replace(/[يىېۍئ]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/[ةہۀەھه]/g, "ه")
    .replace(/[أإآ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/\s+/g, " ")
    .trim();

// Each row: the English word used in menu labels, then the words people type for it.
const CONCEPTS: [string, string[]][] = [
  ["cash", ["cash", "کیش", "نقد", "naqad", "naqd", "نغدې"]],
  ["roznamcha", ["roznamcha", "روزنامچہ", "روزنامچه", "daybook", "يومية"]],
  ["account", ["account", "accounts", "اکاؤنٹ", "کھاتہ", "کھاتا", "khata", "khaata", "حساب"]],
  ["ledger", ["ledger", "لیجر", "دفتر الأستاذ", "دفتر کل"]],
  ["purchase", ["purchase", "buy", "خرید", "خریداری", "kharid", "khareed", "شراء", "پیرود"]],
  ["sales", ["sale", "sales", "فروخت", "farokht", "بیع", "فروش", "پلور", "مبيعات"]],
  ["customer", ["customer", "client", "کسٹمر", "گاہک", "gahak", "مشتری", "عميل"]],
  ["expense", ["expense", "expenses", "خرچ", "خرچہ", "اخراجات", "kharch", "kharcha", "هزینه", "مصرف", "لګښت"]],
  ["transfer", ["transfer", "ٹرانسفر", "منتقلی", "انتقال", "تحويل"]],
  ["payment", ["payment", "ادائیگی", "پیمنٹ", "دفع", "پرداخت", "تادیه"]],
  ["bank", ["bank", "بینک", "بانک", "بنك"]],
  ["stock", ["stock", "اسٹاک", "سٹاک", "مال", "ذخیرہ", "مخزون", "انبار"]],
  ["report", ["report", "reports", "رپورٹ", "تقرير", "گزارش", "راپور"]],
  ["user", ["user", "users", "یوزر", "صارف", "کاربر", "مستخدم", "کارن"]],
  ["branch", ["branch", "برانچ", "شاخ", "فرع", "شعبه", "څانګه"]],
  ["country", ["country", "ملک", "کنٹری", "کشور", "دولة", "هېواد"]],
  ["shipping", ["shipping", "shipment", "شپنگ", "کنٹینر", "container", "شحن", "کشتیرانی"]],
  ["loading", ["loading", "لوڈنگ", "بارگیری", "تحميل"]],
  ["clearing", ["clearing", "customs", "کلیئرنگ", "کسٹم", "گمرک", "جمارك"]],
  ["exchange", ["exchange", "currency", "کرنسی", "صرافی", "ایکسچینج", "عملة", "ارز"]],
  ["email", ["email", "mail", "ای میل", "برېښنالیک", "ایمیل", "بريد"]],
  ["whatsapp", ["whatsapp", "واٹس ایپ", "واٹسایپ", "واتساب"]],
  ["invoice", ["invoice", "bill", "بل", "انوائس", "فاتورة", "فاکتور"]],
  ["goods", ["goods", "product", "items", "سامان", "جنس", "بضائع", "کالا"]],
  ["salary", ["salary", "employee", "staff", "تنخواہ", "ملازم", "tankhwah", "راتب", "حقوق"]],
  ["setting", ["setting", "settings", "سیٹنگ", "ترتیبات", "تنظیمات", "إعدادات"]],
];

const STOP = new Set(
  ("how to do i the a an of in on for is are where can make add open find show me new form entry page please " +
    "kaise kese kahan kidhar kidar ka ki ke ko se me mein hai hain karo karna karte karni karun nikale nikalna " +
    "کیسے کہاں کدھر کا کی کے کو سے میں ہے ہیں کرو کرنا کرتے کریں فارم انٹری صفحہ نیا نئی بنائیں بنائے مجھے بتاؤ بتائیں دکھاؤ " +
    "كيف أين في من على إلى نموذج صفحة " +
    "چگونه چطور کجا است در از به را فرم صفحه " +
    "څنګه چیرې چیرته چېرته کې ده دی فورمه پاڼه").split(" ").map(normalizeText)
);

/** A question about where something is, or how an entry is made - not a request for figures or a record. */
export function asksWhereOrHow(question: string): boolean {
  return /(how (do|to|can)|where (is|do|can|to)|which (form|page)|\bform\b|\bentry\b|kaise|kese|kahan|kidhar|kidar|کیسے|کہاں|کدھر|فارم|انٹری|کیف|أين|كيف|نموذج|چطور|چگونه|کجا|فرم|څنګه|چیرته|چیرې|چېرته|فورمه)/i.test(question);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** whole-word match, so "بل" (bill) does not match inside "قابل" */
const hasWord = (text: string, word: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(word)}($|[^\\p{L}\\p{N}])`, "iu").test(text);

export function findPages<P extends FinderPage>(query: string, pages: P[], limit = 8): P[] {
  const q = normalizeText(query);
  if (!q) return [];
  const concepts = CONCEPTS.filter(([, words]) => words.some((w) => hasWord(q, normalizeText(w))));
  const used = new Set(concepts.flatMap(([, words]) => words.map(normalizeText)));
  const words = q
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w) && !used.has(w));

  const scored = pages.map((page) => {
    const names = [page.label, page.title, ...(page.names ?? [])].map(normalizeText);
    const label = names.join(" | ");
    const section = normalizeText(page.section);
    // the exact name of a page, in any language, always comes first
    let score = names.includes(q) ? 100 : label.includes(q) ? 20 : 0;
    for (const [english] of concepts) {
      if (label.includes(english)) score += 5;
      else if (section.includes(english)) score += 1;
    }
    for (const w of words) {
      if (label.includes(w)) score += 4;
      else if (section.includes(w)) score += 1;
    }
    return { page, score };
  });

  const best = Math.max(0, ...scored.map((s) => s.score));
  return scored
    // drop the weak tail once something matches clearly
    .filter((s) => s.score > 0 && s.score * 6 >= best)
    .sort((a, b) => b.score - a.score || a.page.label.length - b.page.label.length)
    .slice(0, limit)
    .map((s) => s.page);
}
