/**
 * The message to the customer (owner, 29-Dec-2026): it stands at the bottom of every bill made for a customer and is the text that
 * goes with the bill on WhatsApp or by e-mail. Its number, date and total are those of that bill, its words are in the bill's
 * language. Whatever the bill does not say is left out; nothing is guessed.
 */
import { shareLang } from "@/lib/whatsapp/share-messages";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

export type CustomerBillFacts = { name?: string | null; number?: string | null; date?: string | null; total?: number | null; currency?: string | null; /** what is still to be paid, when the bill keeps it */ left?: number | null; /** the page where the customer sees the bill */ link?: string | null };
type Words = { hello: (n: string) => string; customer: string; ready: (n: string) => string; readyNoNumber: string; date: string; total: string; left: string; see: string; thanks: string; stop: string };

const WORDS: Record<string, Words> = {
  en: { hello: (n) => `Dear ${n},`, customer: "customer", ready: (n) => `your bill no. ${n} is ready.`, readyNoNumber: "your bill is ready.", date: "Date", total: "Total amount", left: "Left to pay", see: "See the bill", thanks: "Thank you.", stop: "." },
  ur: { hello: (n) => `محترم ${n}،`, customer: "کسٹمر", ready: (n) => `آپ کا بل نمبر ${n} تیار ہے۔`, readyNoNumber: "آپ کا بل تیار ہے۔", date: "تاریخ", total: "کل رقم", left: "باقی رقم", see: "بل دیکھیں", thanks: "شکریہ", stop: "۔" },
  ar: { hello: (n) => `السيد/السادة ${n}،`, customer: "العميل الكريم", ready: (n) => `فاتورتكم رقم ${n} جاهزة.`, readyNoNumber: "فاتورتكم جاهزة.", date: "التاريخ", total: "المبلغ الإجمالي", left: "المبلغ المتبقي", see: "عرض الفاتورة", thanks: "شكرًا لكم", stop: "." },
  fa: { hello: (n) => `${n} گرامی،`, customer: "مشتری", ready: (n) => `بل شماره ${n} شما آماده است.`, readyNoNumber: "بل شما آماده است.", date: "تاریخ", total: "مبلغ کل", left: "مبلغ باقی‌مانده", see: "دیدن بل", thanks: "با تشکر", stop: "." },
  ps: { hello: (n) => `ښاغلی ${n}،`, customer: "پېرودونکی", ready: (n) => `ستاسو بل شمېره ${n} چمتو دی.`, readyNoNumber: "ستاسو بل چمتو دی.", date: "نېټه", total: "ټوله رقم", left: "پاتې رقم", see: "بل وګورئ", thanks: "مننه", stop: "." },
};

const amount = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v?: string | null) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? "")); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(v ?? "").trim(); };
const said = (v?: string | null) => { const s = String(v ?? "").trim(); return s && s !== "—" && s !== "-" ? s : ""; };

/** The message in parts; `hold` keeps a number or a code together when the paper reads from the right. */
function parts(lang: string, f: CustomerBillFacts, hold: (s: string) => string, plain: (s: string) => string): string[] {
  const w = WORDS[shareLang(lang)], no = said(f.number), money = (v: number) => hold(`${said(f.currency) ? `${said(f.currency)} ` : ""}${amount(v)}`);
  return [
    `${w.hello(plain(said(f.name) || w.customer))} ${no ? w.ready(hold(no)) : w.readyNoNumber}`,
    said(f.date) ? `${w.date}: ${hold(day(f.date))}${w.stop}` : "",
    Number(f.total) > 0 ? `${w.total}: ${money(Number(f.total))}${w.stop}` : "",
    Number(f.left) > 0 && Number(f.left) !== Number(f.total) ? `${w.left}: ${money(Number(f.left))}${w.stop}` : "",
  ].filter(Boolean);
}

/** For WhatsApp and e-mail. */
export function customerMessage(lang: string, f: CustomerBillFacts): string {
  const w = WORDS[shareLang(lang)], same = (s: string) => s;
  return [...parts(lang, f, same, same), f.link ? `${w.see}: ${f.link}` : "", w.thanks].filter(Boolean).join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** For the bottom of the paper. */
export function customerMessageHtml(lang: string, f: CustomerBillFacts): string {
  return `<div data-customer-message style="flex:none;margin:8px 0;padding:6px 12px;border:1px solid #b9c9dd;border-radius:6px;background:#f5f8fc;color:#12325e;font-size:9pt;line-height:1.7;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact">${parts(lang, f, (s) => `<bdi dir="ltr" style="white-space:nowrap;font-weight:700">${esc(s)}</bdi>`, (s) => `<bdi>${esc(s)}</bdi>`).join(" ")} ${WORDS[shareLang(lang)].thanks}</div>`;
}

/** A sales document that asks for money; a contract, a packing list or a loading paper is not a bill. */
const BILLS = new Set(["sales_invoice", "tax_invoice", "commercial_invoice", "export_invoice", "proforma_invoice"]);
export function customerBillFacts(input: TradeDocumentInput): CustomerBillFacts | null {
  if (input.txnKind !== "sales" || !BILLS.has(input.docType)) return null;
  const x = input.totals ?? {};
  return { name: input.buyer?.name || input.buyer?.accountName, number: input.docNo, date: input.docDate, total: Number(x.grandTotal ?? x.subTotal ?? input.goods.reduce((s, g) => s + (Number(g.amount) || 0), 0)), currency: input.currency, link: input.publicUrl };
}

/** Where the paper's closing begins: the place a template marks, else its signatures, else its foot line. */
const CLOSINGS = [/<!--closing-->/g, /<section class="bl sg"/g, /<div class="(?:stamp-row|signs|sign-row|sign-grid)"/g, /<div class="sign"/g, /<div class="foot(?:er)?"/g];
export function withCustomerMessage(html: string, input: TradeDocumentInput): string {
  const facts = customerBillFacts(input);
  if (!facts || html.includes("data-customer-message")) return html;
  const note = customerMessageHtml(input.lang, facts);
  for (const mark of CLOSINGS) { const at = [...html.matchAll(mark)].pop()?.index; if (at !== undefined) return html.slice(0, at) + note + html.slice(at); }
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${note}</body>`) : html + note;
}
