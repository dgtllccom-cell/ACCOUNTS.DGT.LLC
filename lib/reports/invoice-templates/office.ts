/**
 * Purchase and Sales documents on the DGT Office Studio templates. One layout for every document type; the design, the
 * paper and the table columns are chosen per document type in the print preview. All figures come from TradeDocumentInput,
 * already worked out by the bill. A value the bill does not carry is left out, never invented.
 */
import { t } from "@/lib/i18n/ui";
import { printWord, sameHeading } from "@/lib/i18n/print-documents";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, officeDesignOf, ORIGINAL_DESIGN, type FormDesign, leaveOutParts } from "@/lib/print-templates/form-design";
import { chosenColumns, defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import type { PrintColumn, PrintDocument, PrintField, PrintLang } from "@/lib/print-templates/types";
import { localLineAmount, priceBasisLabel } from "@/lib/reports/trade-documents/line-money";
import { documentAmountInWords } from "@/lib/utils/number-to-words-i18n";
import { documentName } from "@/lib/reports/trade-documents/document-names";
import type { TradeDocumentInput, TradeLineItem, TradeParty } from "@/lib/reports/trade-documents/types";
import { invoiceQrSvg, isReal, money, num, prepareInvoiceData } from "./shared";
import type { InvoiceTemplateFlags } from "./types";
import { reportLineTitles } from "./booking-reports-block";

export const OFFICE_TEMPLATE_ID = "dgt_office" as const;

/** One design for each document type, wherever it is opened from. */
export const invoiceFormKey = (docType: string, nameId?: string | null): string => `invoice|${documentName(nameId)?.id ?? docType}`;

const TAXED = ["tax_invoice", "sales_invoice", "purchase_invoice"];
const has = (goods: TradeLineItem[], key: keyof TradeLineItem) => goods.some((g) => isReal(g[key]));
const sum = (goods: TradeLineItem[], key: "taxAmount") => (has(goods, key) ? goods.reduce((s, g) => s + (Number(g[key]) || 0), 0) : null);

/** A rate is printed in full: 3.6725 is never shortened to 3.673. */
const exactRate = (rate: number) => rate.toLocaleString("en-US", { maximumFractionDigits: 8 });

/** The share of tax on a line, only when the bill has both figures. */
function taxRate(line: TradeLineItem): string {
  const amount = Number(line.amount), tax = Number(line.taxAmount);
  if (line.taxAmount == null || !Number.isFinite(tax) || !(amount > 0)) return "";
  return `${Math.round((tax / amount) * 10000) / 100}%`;
}

export function officeInvoiceDocument(input: TradeDocumentInput, flags: InvoiceTemplateFlags): PrintDocument {
  const d = prepareInvoiceData(input, flags);
  const lang = d.lang as PrintLang;
  const tt = (key: string) => t(lang, `tdoc.${key}`);
  const goods = input.goods ?? [];
  const totals = input.totals ?? {};
  const br = input.branding;
  const cur = input.currency || "";
  const taxWord = input.taxTerms?.taxLabel || tt("tax");
  const taxIdWord = input.taxTerms?.taxIdLabel || tt("tax_id");
  // a branch without a company profile has its country's name in the branding: that is never printed as a company
  const company = br.legalName || (isReal(br.entityName) && br.entityName !== br.countryName ? br.entityName : "") || "";

  const same = (a?: string | null, b?: string | null) => isReal(a) && String(a).trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
  // our own address and name fill the gaps of our own side only: the seller of a sale, the buyer of a purchase.
  // A supplier without a saved address is printed without one, never with ours.
  const party = (role: string, p: TradeParty | null | undefined, ours = false) => {
    const own = ours && !p?.other && (input.txnKind === "sales" || !isReal(p?.name) || same(p?.name, company));
    const name = p?.name || (own ? company : p?.accountName) || p?.accountName || "";
    const lines = [
      name || "—",
      [p?.accountCode, p?.accountName !== name ? p?.accountName : null].filter(isReal).join(" — "),
      isReal(p?.accountNumber) && p?.accountNumber !== p?.accountCode ? `${tt("account_number")}: ${p?.accountNumber}` : "",
      p?.address || (own ? br.address : "") || p?.country || "",
      isReal(p?.phone) ? `${tt("phone")}: ${p?.phone}` : "",
      p?.email || "",
      isReal(p?.registrationNumber) ? `${t(lang, "ledger.registration_number")}: ${p?.registrationNumber}` : "",
      isReal(p?.taxId) ? `${taxIdWord}: ${p?.taxId}` : "",
    ];
    return { role, lines: lines.filter((l): l is string => isReal(l)) };
  };

  // ── goods ──
  const withPrice = !d.isPacking;
  const showTax = withPrice && flags.showTax && has(goods, "taxAmount");
  const basis = goods.map((g) => priceBasisLabel(g).replace(/^Per /, ""));
  // a bill made in one currency and settled in another (PKR bill, AED books): its frozen rate and each line in the final
  // currency print as two columns (owner 31-Dec-2026); either can be left out under Settings → Table columns
  const rate = Number(input.exchangeRate);
  const local = input.functionalCurrency;
  const foreign = rate > 0 && rate !== 1 && isReal(local) && local !== cur;
  const fxSign = input.exchangeRateDivides ? "÷" : "×";
  const localOf = (g: TradeLineItem) => (isReal(g.amount) ? localLineAmount(g, rate, !!input.exchangeRateDivides) : null);
  const pair = (gross: unknown, net: unknown) => (isReal(gross) || isReal(net) ? [gross, net].map((v) => (isReal(v) ? num(v) : "—")).join("\n") : "");
  const COLUMNS: Array<[key: string, label: string, align: PrintColumn["align"], width: number, shown: boolean, cell: (g: TradeLineItem, i: number) => string, total?: string]> = [
    ["sn", tt("col_sr"), "center", 5, true, (_g, i) => String(i + 1)],
    ["goods", tt("col_description"), "start", 22, true, (g) => g.description || "", tt("totals")],
    ["brand", tt("brand"), "start", 10, has(goods, "brand"), (g) => g.brand || ""],
    ["size", tt("size"), "start", 8, has(goods, "size"), (g) => g.size || ""],
    ["hs", tt("col_hs"), "start", 10, has(goods, "hsCode"), (g) => g.hsCode || ""],
    ["packing", tt("col_packing"), "start", 10, d.isPacking && has(goods, "packing"), (g) => g.packing || ""],
    ["packages", tt("col_packages"), "end", 9, d.isPacking && has(goods, "packages"), (g) => (isReal(g.packages) ? num(g.packages) : ""), isReal(totals.totalPackages) ? num(totals.totalPackages) : ""],
    ["qty", tt("col_qty"), "end", 10, true, (g) => [isReal(g.quantity) ? num(g.quantity) : isReal(g.packages) ? num(g.packages) : "", g.unit].filter(isReal).join("\n"), isReal(totals.totalQuantity) ? num(totals.totalQuantity) : ""],
    // one box: gross above, net below; a dash keeps each figure on its own line
    ["weight", `${tt("col_gross_wt")}\n${tt("col_net_wt")}`, "end", 18, has(goods, "grossWeight") || has(goods, "netWeight"), (g) => pair(g.grossWeight, g.netWeight), pair(totals.totalGrossWeight, totals.totalNetWeight)],
    // the price, and under it the currency the bill was made in
    ["price", tt("col_unit_price"), "end", 12, withPrice, (g, i) => (isReal(g.unitPrice) ? `${money(g.unitPrice)}\n${[cur, basis[i]].filter(Boolean).join(" / ")}` : "")],
    ["discount", t(lang, "invtpl.col_discount"), "end", 9, withPrice && flags.showDiscount && has(goods, "discount"), (g) => (isReal(g.discount) ? money(g.discount) : "")],
    ["amount", tt("col_amount"), "end", 12, withPrice, (g) => (isReal(g.amount) ? money(g.amount) : ""), isReal(totals.subTotal) ? money(totals.subTotal) : ""],
    ["rate", `${taxWord} %`, "end", 7, showTax, taxRate],
    ["tax", taxWord, "end", 10, showTax, (g) => (isReal(g.taxAmount) ? money(g.taxAmount) : ""), isReal(totals.taxAmount) ? money(totals.taxAmount) : ""],
    ["final", tt("col_final_amount"), "end", 12, showTax, (g) => (isReal(g.amount) ? money(Number(g.amount) + (Number(g.taxAmount) || 0)) : "")],
    ["fx", tt("exchange_rate"), "end", 9, withPrice && foreign, (g) => (isReal(g.amount) ? `\u2066${fxSign} ${exactRate(rate)}\u2069` : "")],
    ["local", `${tt("col_final_amount")}\n${local ?? ""}`, "end", 13, withPrice && foreign, (g) => { const v = localOf(g); return v === null ? "" : money(v); }, foreign ? money(goods.reduce((s2, g) => s2 + (localOf(g) ?? 0), 0)) : ""],
  ];
  const used = COLUMNS.filter((c) => c[4]);

  // ── totals ──
  const taxTotal = isReal(totals.taxAmount) ? Number(totals.taxAmount) : sum(goods, "taxAmount");
  const grand = Number(totals.grandTotal ?? totals.subTotal ?? goods.reduce((s, g) => s + (Number(g.amount) || 0), 0));
  const line = (key: string, value: unknown): PrintField[] => (isReal(value) ? [{ label: tt(key), value: `${money(value)} ${cur}` }] : []);
  const localTotal = foreign ? localLineAmount({ amount: grand }, rate, !!input.exchangeRateDivides) : null;
  const sums: NonNullable<PrintDocument["totals"]> = withPrice ? [
    ...line("subtotal", totals.subTotal), ...line("freight", totals.freight), ...line("insurance", totals.insurance),
    ...(flags.showTax && (taxTotal !== null || TAXED.includes(input.docType)) ? [{ label: taxWord, value: taxTotal === null ? "—" : `${money(taxTotal)} ${cur}` }] : []),
    { label: tt("grand_total"), value: `${money(grand)} ${cur}`, strong: true },
    ...line("advance", totals.advanceAmount), ...line("balance", totals.balanceAmount),
    ...(foreign ? [{ label: tt("exchange_rate"), value: input.exchangeRateDivides ? `1 ${local} = ${exactRate(rate)} ${cur}` : `1 ${cur} = ${exactRate(rate)} ${local}` }] : []),
    ...(localTotal !== null ? [{ label: tt("final_currency_total"), value: `${money(localTotal)} ${local}` }] : []),
  ] : [];

  // ── references, delivery, transport ──
  const tr = input.transport;
  const seen = new Set<string>();
  const fields = [
    ...d.metaRows.slice(2), ...d.deliveryRows, ...d.transportRows,
    ...(isReal(tr?.placeOfDelivery) ? [{ label: tt("place_delivery"), value: String(tr?.placeOfDelivery) }] : []),
    ...(isReal(tr?.finalDestination) ? [{ label: tt("final_destination"), value: String(tr?.finalDestination) }] : []),
    ...(input.extraLines ?? []),
  ].filter((f) => isReal(f.value) && !seen.has(f.label) && seen.add(f.label));

  const b = flags.showBankDetails && withPrice ? input.bank : null;
  const bank = b ? ([["account_title", b.accountTitle], ["bank_name", b.bankName], ["bank_branch", b.branchName], ["account_number", b.accountNumber], ["iban", b.iban], ["swift", b.swift], ["account_currency", b.currency]] as const)
    .filter(([, v]) => isReal(v)).map(([k, v]) => ({ label: tt(k), value: String(v) }))
    .concat(isReal(b.bankAddress) ? [{ label: printWord("address", lang), value: String(b.bankAddress) }] : []) : [];
  // a contract: the terms numbered one by one, and each written report under its own heading
  const route = new Set(d.isContract ? [...d.deliveryRows, ...d.transportRows].map((r) => r.label) : []);
  const terms = d.isContract ? fields.filter((f) => route.has(f.label)).map((f) => `${f.label}: ${f.value}`) : [];
  const sections: NonNullable<PrintDocument["sections"]> = d.isContract && input.bookingReports
    // the same headings as the reports sheet and Settings → Lines (one tick per report)
    ? reportLineTitles(lang as never).map(([k, title]) => [title, input.bookingReports?.[k]] as const).filter(([, v]) => isReal(v)).map(([title, v]) => ({ title, columns: [], rows: [], empty: String(v) }))
    : [];
  if (input.docType === "tax_invoice" && showTax) {
    // the tax of the lines added up by HS code, as the bill saved them
    const byCode = new Map<string, { taxable: number; tax: number }>();
    for (const g of goods) {
      const code = isReal(g.hsCode) ? String(g.hsCode) : "—", now = byCode.get(code) ?? { taxable: 0, tax: 0 };
      byCode.set(code, { taxable: now.taxable + (Number(g.amount) || 0), tax: now.tax + (Number(g.taxAmount) || 0) });
    }
    const all = [...byCode.entries()], added = (k: "taxable" | "tax") => all.reduce((s, [, v]) => s + v[k], 0);
    const word = (key: string) => t(lang, `itpl.tx_${key}` as never);
    sections.push({
      title: tt("tax_summary"),
      columns: [{ key: "code", label: tt("col_hs"), width: 30 }, { key: "taxable", label: word("taxable_value"), align: "end", width: 25 }, { key: "rate", label: word("tax_rate"), align: "end", width: 15 }, { key: "tax", label: word("tax_amount"), align: "end", width: 30 }],
      rows: all.map(([code, v]) => ({ code, taxable: money(v.taxable), rate: v.taxable > 0 ? `${Math.round((v.tax / v.taxable) * 10000) / 100}%` : "", tax: `${money(v.tax)} ${cur}` })),
      foot: { code: word("total"), taxable: money(added("taxable")), rate: "", tax: `${money(added("tax"))} ${cur}` },
      note: `${tt("tax_in_words")}: ${documentAmountInWords(added("tax"), cur, input.lang)}`,
    });
  }
  if (input.nameId === "invoice_packing_list" && goods.length) {
    const PACK = COLUMNS.map((c) => (["packing", "packages"].includes(c[0]) ? ([...c.slice(0, 4), has(goods, c[0] as keyof TradeLineItem), ...c.slice(5)] as unknown as typeof c) : c))
      .filter((c) => c[4] && ["sn", "goods", "packing", "packages", "qty", "weight"].includes(c[0]));
    sections.push({
      title: tt("t_packing_list"), columns: PACK.map(([key, label, align, width]) => ({ key, label, align, width })),
      rows: goods.map((g, i) => Object.fromEntries(PACK.map((c) => [c[0], c[5](g, i)]))),
      foot: goods.length > 1 ? Object.fromEntries(PACK.map((c) => [c[0], c[6] ?? ""])) : undefined,
    });
  }

  return {
    kind: d.isPacking ? "packing-list" : "commercial-invoice",
    title: d.docTitle, number: input.docNo, date: d.docDate,
    company: { name: company, address: br.address, phone: br.phone, email: br.email, website: br.website, taxNumber: br.taxNumber, taxLabel: input.taxTerms?.taxIdLabel, logoUrl: br.logoUrl, stampUrl: br.stampUrl },
    parties: [
      party(tt(d.isPacking ? "shipper" : "seller"), input.seller, input.txnKind === "sales"), party(tt(d.isPacking ? "consignee" : "buyer"), input.buyer, input.txnKind === "purchase"),
      ...(isReal(input.notifyParty?.name) ? [party(tt("notify_party"), input.notifyParty)] : []),
    ],
    fields: d.isContract ? fields.filter((f) => !route.has(f.label)) : fields,
    sections,
    columns: used.map(([key, label, align, width]) => ({ key, label, align, width })),
    rows: goods.length ? goods.map((g, i) => Object.fromEntries(used.map((c) => [c[0], c[5](g, i)]))) : [{ goods: tt("no_goods") }],
    foot: goods.length > 1 ? Object.fromEntries(used.map((c) => [c[0], c[6] ?? ""])) : undefined,
    totals: sums,
    amountWords: withPrice ? (d.amountInWords ?? "").replace(/^[^:]*:\s*/, "") : null,
    bank,
    terms,
    notes: isReal(input.notes) ? { label: tt(d.isContract ? "contract_terms" : "notes"), text: String(input.notes) } : { label: tt("declaration"), text: tt("declaration_text") },
    signatures: [d.signLeft, d.signRight],
    closing: input.docType === "tax_invoice" ? t(lang, "itpl.tx_computer_generated") : null,
    qrSvg: flags.showQr ? invoiceQrSvg(input.publicUrl, 90) : null,
  };
}

export function renderOfficeInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const chosen: FormDesign = cleanFormDesign(flags.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? officeDesignOf(invoiceFormKey(input.docType, input.nameId)) : chosen.design };
  const lang = (input.lang || "en") as PrintLang;
  const orientation = input.orientation ?? design.orientation ?? "portrait";
  const doc = leaveOutParts(officeInvoiceDocument(input, flags), chosen);
  if (flags.finalColumns && doc.columns?.length) {
    // nobody can change the columns here any more, so a column left out of the print is left out of the page itself
    doc.columns = chosenColumns((doc.columns ?? []).map((c) => ({ ...c, key: design.hideColumns?.some((h) => sameHeading(h, c.label.replace("\n", " / "))) ? `off:${c.key}` : c.key })), { hideColumns: (doc.columns ?? []).map((c) => `off:${c.key}`), addColumns: design.addColumns });
  }
  return renderFlowDocument(doc, {
    ...defaultOptions(doc.kind, lang), textSize: 86, design: design.design, accent: design.accent ?? "", pageColour: design.pageColour, paper: design.paper, orientation,
    customWidthMm: design.customWidthMm, customHeightMm: design.customHeightMm, marginMm: designMargin(design),
    showLogo: flags.showLogo, showSignatures: flags.showSignature, showHeader: flags.showHeaderFooter, showQr: flags.showQr,
  }, frameCss(design));
}
