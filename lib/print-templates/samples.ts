import type { PrintCompany, PrintDocument, PrintLang } from "./types";
import { columnsFor, documentTitle, findDocumentKind } from "./documents";
import { pick5, printWord, type PrintWordKey } from "@/lib/i18n/print-documents";

const GOODS = ["Sample goods", "نمونے کا مال", "بضاعة تجريبية", "کالای نمونه", "د نمونې مال"] as const;
const PERSON = ["Sample name", "نمونہ نام", "اسم تجريبي", "نام نمونه", "د نمونې نوم"] as const;
const ANY = ["Sample", "نمونہ", "تجريبي", "نمونه", "نمونه"] as const;
const PLACE = ["Sample city", "نمونہ شہر", "مدينة تجريبية", "شهر نمونه", "د نمونې ښار"] as const;
const TEXT = [
  ["This is sample text. It shows how a letter or contract looks on the paper you chose.", "یہ نمونے کی تحریر ہے۔ اس سے معلوم ہوتا ہے کہ آپ کے چنے ہوئے کاغذ پر خط یا معاہدہ کیسا نظر آئے گا۔", "هذا نص تجريبي يوضح شكل الرسالة أو العقد على الورق الذي اخترته.", "این متن نمونه است و نشان می‌دهد نامه یا قرارداد روی کاغذ انتخابی چگونه دیده می‌شود.", "دا د نمونې متن دی. ښیي چې لیک یا تړون ستاسو پر ټاکلي کاغذ څنګه ښکاري."],
  ["Write your own words in the Content section. The design, language and paper can be changed at any time.", "مواد کے حصے میں اپنی تحریر لکھیں۔ ڈیزائن، زبان اور کاغذ کسی بھی وقت بدلے جا سکتے ہیں۔", "اكتب نصك في قسم المحتوى. يمكن تغيير التصميم واللغة والورق في أي وقت.", "متن خود را در بخش محتوا بنویسید. طرح، زبان و کاغذ هر زمان قابل تغییر است.", "خپل متن د منځپانګې په برخه کې ولیکئ. ډیزاین، ژبه او کاغذ هر وخت بدلېدای شي."],
] as const;

const SAMPLE: Partial<Record<PrintWordKey, string>> = {
  number: "INV-0001", code: "A-001", qty: "100", unit: "KG", price: "10.00", amount: "1,000.00", cartons: "20", net_weight: "1,000", gross_weight: "1,040", volume: "2.50",
  ordered: "100", received: "98", difference: "-2", debit: "500.00", credit: "0.00", balance: "1,500.00", opening: "1,000.00", closing: "1,500.00", stock_in: "200", stock_out: "50",
  hs_code: "0000.00", lot: "LOT-001", reference: "REF-001", container: "ABCD 0000000", seal: "SL-0001", truck: "TRK-001", date: "01/01/2027", due_date: "31/01/2027", valid_until: "31/01/2027",
  joining_date: "01/01/2027", period: "01/01/2027 - 31/01/2027", check_in: "09:00", check_out: "18:00", earnings: "1,000.00", deductions: "0.00", paid: "500.00", phone: "+000 000 0000", id_number: "ID-0001", incoterm: "FOB",
};

/** What a blank or sample value for a word looks like. Sample figures are round numbers no one can mistake for a record. */
function sampleValue(key: PrintWordKey, lang: PrintLang, row: number): string {
  if (key === "sn") return String(row + 1);
  if (key === "goods" || key === "description") return `${pick5(GOODS, lang)} ${row + 1}`;
  if (key === "employee" || key === "name" || key === "driver" || key === "customer" || key === "account") return pick5(PERSON, lang);
  if (["origin", "destination", "port_loading", "port_discharge", "nationality"].includes(key)) return pick5(PLACE, lang);
  return SAMPLE[key] ?? pick5(ANY, lang);
}

export function sampleDocument(kindId: string, lang: PrintLang, company: PrintCompany, rows = 3): PrintDocument {
  const k = findDocumentKind(kindId);
  const w = (key: PrintWordKey) => printWord(key, lang);
  const trade = k.family === "trade" || k.family === "receipt";
  const money = (k.columns as readonly string[]).includes("amount") && trade;
  return {
    kind: k.id, title: documentTitle(k, lang), number: k.family === "letter" || k.family === "certificate" ? "" : "0001", date: "01/01/2027", company,
    parties: k.id === "appreciation" ? [{ role: w("name"), lines: [pick5(PERSON, lang)] }] : k.parties.map((p) => ({ role: w(p), lines: [pick5(PERSON, lang), pick5(PLACE, lang), "+000 000 0000"] })),
    fields: k.fields.map((f) => ({ label: w(f), value: f === "lot" ? "LOT-001" : sampleValue(f, lang, 0) })),
    columns: columnsFor(k, lang),
    rows: k.columns.length ? Array.from({ length: rows }, (_, i) => Object.fromEntries(k.columns.map((c) => [c, sampleValue(c, lang, i)]))) : [],
    totals: money ? [{ label: w("subtotal"), value: "3,000.00" }, { label: w("tax"), value: "0.00" }, { label: w("total"), value: "3,000.00", strong: true }] : k.id === "payslip" ? [{ label: w("net_pay"), value: "3,000.00", strong: true }] : [],
    amount: k.family === "voucher" ? "1,000.00" : null,
    paragraphs: k.family === "letter" || k.family === "certificate" ? TEXT.map((t) => pick5(t, lang)) : [],
    terms: [], bank: [], signatures: k.signatures.map(w),
  };
}

/** The same form with nothing filled in, for writing a real document. */
export function blankDocument(kindId: string, lang: PrintLang, company: PrintCompany): PrintDocument {
  const s = sampleDocument(kindId, lang, company, 1);
  return {
    ...s, number: "", date: "", amount: s.amount === null ? null : "", amountWords: "",
    parties: s.parties?.map((p) => ({ ...p, lines: [] })), fields: s.fields?.map((f) => ({ ...f, value: "" })),
    rows: s.rows?.map((r) => Object.fromEntries(Object.keys(r).map((key) => [key, ""]))), totals: s.totals?.map((t) => ({ ...t, value: "" })), paragraphs: [],
  };
}
