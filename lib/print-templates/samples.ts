import { studioWord } from "@/lib/i18n/office-studio";
import type { PrintCompany, PrintDocument, PrintLang } from "./types";
import { columnsFor, documentTitle, findDocumentKind, PURCHASE_TRANSFER_BILL_KIND } from "./documents";
import { samplePurchaseBillDocument } from "@/lib/reports/purchase-bill/build-purchase-bill";
import { printName, printWord, type PrintWordKey } from "@/lib/i18n/print-documents";


const SAMPLE: Partial<Record<PrintWordKey, string>> = {
  number: "INV-0001", code: "A-001", qty: "100", unit: "KG", price: "10.00", amount: "1,000.00", cartons: "20", net_weight: "1,000", gross_weight: "1,040", volume: "2.50",
  ordered: "100", received: "98", difference: "-2", debit: "500.00", credit: "0.00", balance: "1,500.00", opening: "1,000.00", closing: "1,500.00", stock_in: "200", stock_out: "50",
  hs_code: "0000.00", lot: "LOT-001", reference: "REF-001", container: "ABCD 0000000", seal: "SL-0001", truck: "TRK-001", date: "01/01/2027", due_date: "31/01/2027", valid_until: "31/01/2027",
  joining_date: "01/01/2027", period: "01/01/2027 - 31/01/2027", check_in: "09:00", check_out: "18:00", earnings: "1,000.00", deductions: "0.00", paid: "500.00", phone: "+000 000 0000", id_number: "ID-0001", incoterm: "FOB",
};

/** What a blank or sample value for a word looks like. Sample figures are round numbers no one can mistake for a record. */
function sampleValue(key: PrintWordKey, lang: PrintLang, row: number): string {
  if (key === "sn") return String(row + 1);
  if (key === "goods" || key === "description") return `${printName("s", "goods", lang)} ${row + 1}`;
  if (key === "employee" || key === "name" || key === "driver" || key === "customer" || key === "account") return printName("s", "person", lang);
  if (["origin", "destination", "port_loading", "port_discharge", "nationality"].includes(key)) return printName("s", "place", lang);
  return SAMPLE[key] ?? printName("s", "any", lang);
}

export function sampleDocument(kindId: string, lang: PrintLang, company: PrintCompany, rows = 3): PrintDocument {
  const k = findDocumentKind(kindId);
  // a document the ERP makes from a real record shows its real layout, with sample figures
  if (k.id === PURCHASE_TRANSFER_BILL_KIND) return samplePurchaseBillDocument(lang, company.name ? company : { ...company, name: studioWord("co_example", lang) });
  const w = (key: PrintWordKey) => printWord(key, lang);
  const trade = k.family === "trade" || k.family === "receipt";
  const money = (k.columns as readonly string[]).includes("amount") && trade;
  return {
    kind: k.id, title: documentTitle(k, lang), number: k.family === "letter" || k.family === "certificate" ? "" : "0001", date: "01/01/2027", company: company.name ? company : { ...company, name: studioWord("co_example", lang) },
    parties: k.id === "appreciation" ? [{ role: w("name"), lines: [printName("s", "person", lang)] }] : k.parties.map((p) => ({ role: w(p), lines: [printName("s", "person", lang), printName("s", "place", lang), "+000 000 0000"] })),
    fields: k.fields.map((f) => ({ label: w(f), value: f === "lot" ? "LOT-001" : sampleValue(f, lang, 0) })),
    columns: columnsFor(k, lang),
    rows: k.columns.length ? Array.from({ length: rows }, (_, i) => Object.fromEntries(k.columns.map((c) => [c, sampleValue(c, lang, i)]))) : [],
    totals: money ? [{ label: w("subtotal"), value: "3,000.00" }, { label: w("tax"), value: "0.00" }, { label: w("total"), value: "3,000.00", strong: true }] : k.id === "payslip" ? [{ label: w("net_pay"), value: "3,000.00", strong: true }] : [],
    amount: k.family === "voucher" ? "1,000.00" : null,
    paragraphs: k.family === "letter" || k.family === "certificate" ? [printName("s", "text1", lang), printName("s", "text2", lang)] : [],
    terms: [], bank: [], signatures: k.signatures.map(w),
  };
}

/** The same form with nothing filled in, for writing a real document. */
export function blankDocument(kindId: string, lang: PrintLang, company: PrintCompany): PrintDocument {
  const s = sampleDocument(kindId, lang, company, 1);
  return {
    ...s, company, number: "", date: "", amount: s.amount === null ? null : "", amountWords: "",
    parties: s.parties?.map((p) => ({ ...p, lines: [] })), fields: s.fields?.map((f) => ({ ...f, value: "" })),
    rows: s.rows?.map((r) => Object.fromEntries(Object.keys(r).map((key) => [key, ""]))), totals: s.totals?.map((t) => ({ ...t, value: "" })), paragraphs: [],
  };
}
