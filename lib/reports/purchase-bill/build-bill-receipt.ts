/**
 * Payment papers of one bill (purchase or sale, booking or local), in the DGT Office Studio template. Four kinds:
 *   receipt    the one payment only
 *   summary    the payment with the bill's total, paid and balance
 *   with_bill  the payment with the whole bill: goods, every payment, every loading
 *   statement  the whole bill without one payment standing out
 * Every figure is handed over by the bill screen, so the paper always equals the screen. Read only.
 */
import { t } from "@/lib/i18n/ui";
import { localizeUom } from "@/lib/i18n/uom";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign, leaveOutParts } from "@/lib/print-templates/form-design";
import { defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import type { PrintColumn, PrintDocument, PrintOrientation } from "@/lib/print-templates/types";
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type { FullBillLoading } from "@/lib/purchases/full-bill";
import { day, figure, money } from "./build-purchase-bill";

export type ReceiptKind = "receipt" | "summary" | "with_bill" | "statement";
export const RECEIPT_KINDS: readonly ReceiptKind[] = ["receipt", "summary", "with_bill", "statement"];
export const receiptFormKey = (kind: ReceiptKind, sale: boolean) => `${sale ? "sales" : "purchase"}|receipt-${kind.replace("_", "-")}`;

export type ReceiptPayment = { on: string | null; serial: string; kind: string; debit: string; credit: string; debitNo?: string | null; creditNo?: string | null; amount: number; final: number; balance: number; note?: string | null };
export type ReceiptInput = {
  lang: SupportedLanguage; kind: ReceiptKind; sale: boolean; billNo: string; manualNo?: string | null; billDate?: string | null;
  debit: { code: string; name: string }; credit: { code: string; name: string };
  currency: string; finalCurrency: string; total: number; finalTotal: number | null; paid: number; paidFinal: number; left: number; leftFinal: number; rate: string;
  goods: Array<{ name: string; quantity: number; unit: string; gross: number; net: number; amount: number | null; final: number | null }>;
  payments: ReceiptPayment[]; loadings: FullBillLoading[] | null; payment?: ReceiptPayment | null;
  branding: DocumentBranding | null; orientation?: PrintOrientation; design?: FormDesign | null;
};

const real = (v: unknown) => v !== null && v !== undefined && !["", "-", "—"].includes(String(v).trim());
const col = (key: string, label: string, width: number, align?: PrintColumn["align"]): PrintColumn => ({ key, label, width, align });

export function billReceiptDocument(i: ReceiptInput): PrintDocument {
  const { lang, payment: p, currency: c, finalCurrency: f } = i;
  const b = (k: string) => t(lang, `btr.${k}` as never), fb = (k: string) => t(lang, `fbill.${k}` as never);
  const whole = i.kind === "with_bill" || i.kind === "statement";
  const two = c !== f;
  const both = (a: number, x: number | null) => (two && x != null ? `${money(a)} ${c}\n${money(x)} ${f}` : `${money(a)} ${c}`);
  const br = i.branding;
  const company = br ? br.legalName || (br.entityName && br.entityName !== br.countryName ? br.entityName : "") || "" : "";
  const title = i.kind === "statement" ? fb("r_statement") : t(lang, (i.sale ? "printdoc.t_receipt_voucher" : "printdoc.t_payment_voucher") as never);
  const party = (role: string, a: { code: string; name: string }) => ({ role, lines: [a.name || "—", a.code].filter(real) as string[] });
  return {
    kind: "commercial-invoice", title, number: p && i.kind !== "statement" ? p.serial : i.billNo, date: day(p && i.kind !== "statement" ? p.on : i.billDate),
    company: { name: company, address: br?.address, phone: br?.phone, email: br?.email, website: br?.website, taxNumber: br?.taxNumber, logoUrl: br?.logoUrl, stampUrl: br?.stampUrl },
    parties: p && i.kind !== "statement" ? [party(fb("dr_account"), { code: p.debitNo ?? "", name: p.debit }), party(fb("cr_account"), { code: p.creditNo ?? "", name: p.credit })] : [party(fb("dr_account"), i.debit), party(fb("cr_account"), i.credit)],
    fields: [
      { label: b("bill_no"), value: [i.billNo, i.manualNo].filter(real).join(" / ") }, { label: b("booking_date"), value: day(i.billDate) },
      ...(p && i.kind !== "statement" ? [{ label: b("type"), value: p.kind }] : []), ...(two ? [{ label: b("exchange_rate"), value: `⁦${i.rate}⁩` }] : []),
    ].filter((x) => real(x.value)),
    columns: whole ? [col("n", "#", 5, "center"), col("g", b("goods"), 28), col("q", b("quantity"), 16, "end"), col("w", `${b("gross")}\n${b("net_kg")}`, 16, "end"), col("a", `${b("amount")} (${c})`, 18, "end"), ...(two ? [col("f", `${b("final_amount")} (${f})`, 18, "end")] : [])] : [],
    rows: whole ? i.goods.map((g, k) => ({ n: String(k + 1), g: g.name || "—", q: `${figure(g.quantity)}\n${localizeUom(lang, g.unit)}`, w: `${figure(g.gross)}\n${figure(g.net)}`, a: g.amount == null ? "—" : money(g.amount), f: g.final == null ? "—" : money(g.final) })) : [],
    amount: p && i.kind !== "statement" ? `${money(p.amount)} ${c}${two ? ` = ${money(p.final)} ${f}` : ""}` : null,
    amountWords: p && i.kind !== "statement" ? documentAmountInWords(p.amount, c, lang) : null,
    sections: [
      // which account the money went to and which it came from
      ...(p && i.kind !== "statement" ? [{ title: b("ledger_posting"), columns: [col("s", b("side"), 8, "center"), col("a", b("account"), 40), col("c", b("account_number"), 22), col("v", `${b("amount")} (${c})`, 30, "end")],
        rows: [{ s: "DR", a: p.debit, c: p.debitNo || "—", v: money(p.amount) }, { s: "CR", a: p.credit, c: p.creditNo || "—", v: money(p.amount) }] }] : []),
      ...(i.kind === "receipt" ? [] : [
      { title: b("payment_details"), columns: [col("k", b("payment"), 50), col("v", b("amount"), 50, "end")],
        rows: [{ k: i.sale ? fb("total_sale") : fb("total_purchase"), v: both(i.total, i.finalTotal) }, { k: b("paid_so_far"), v: both(i.paid, i.paidFinal) }], foot: { k: b("balance_left"), v: both(i.left, i.finalTotal == null ? null : i.leftFinal) } },
      ...(whole ? [
        { title: b("payment_entries"), empty: b("no_payments"), columns: [col("n", "#", 3, "center"), col("d", b("date"), 11), col("s", b("serial_no"), 17), col("k", b("type"), 9), col("x", fb("dr_account"), 17), col("y", fb("cr_account"), 17), col("a", `${b("amount")} (${c})`, 13, "end"), col("l", `${b("balance_left")} (${c})`, 13, "end")],
          rows: i.payments.map((x, k) => ({ n: String(k + 1), d: day(x.on), s: x.serial, k: x.kind, x: [x.debit, x.debitNo].filter(real).join("\n") || "—", y: [x.credit, x.creditNo].filter(real).join("\n") || "—", a: money(x.amount), l: money(x.balance) })) },
        { title: b("loading_entries"), empty: i.loadings ? b("no_loadings") : fb("loading_unread"), columns: [col("n", "#", 5, "center"), col("o", b("loading_no"), 20), col("c", b("container"), 22), col("d", b("date"), 14), col("q", b("quantity"), 16, "end"), col("r", b("receiving"), 20)],
          rows: (i.loadings ?? []).map((l, k) => ({ n: String(k + 1), o: l.no, c: l.container ?? "—", d: day(l.on), q: figure(l.quantity), r: l.received ? `${b("is_received")}${l.receivedOn ? `, ${day(l.receivedOn)}` : ""}` : fb("on_way") })) },
      ] : []),
      ]),
    ],
    notes: p?.note && i.kind !== "statement" ? { label: t(lang, "tdoc.notes" as never), text: p.note } : null,
    signatures: [b("sign_prepared"), b("sign_approved")],
  };
}

export function renderBillReceipt(i: ReceiptInput): string {
  const chosen = cleanFormDesign(i.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
  return renderFlowDocument(leaveOutParts(billReceiptDocument(i), chosen), {
    ...defaultOptions("commercial-invoice", i.lang), textSize: 90, design: design.design, accent: design.accent ?? "", pageColour: design.pageColour, paper: design.paper, orientation: i.orientation ?? design.orientation ?? "portrait",
    customWidthMm: design.customWidthMm, customHeightMm: design.customHeightMm, marginMm: designMargin(design), showQr: false,
  }, frameCss(design));
}
