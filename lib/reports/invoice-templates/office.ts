/**
 * Purchase and Sales documents on the DGT Office Studio templates. One layout for every document type; the design, the
 * paper and the table columns are chosen per document type in the print preview. All figures come from TradeDocumentInput,
 * already worked out by the bill. A value the bill does not carry is left out, never invented.
 */
import { t } from "@/lib/i18n/ui";
import { printWord, sameHeading } from "@/lib/i18n/print-documents";
import { cleanFormDesign, DEFAULT_FORM_DESIGN, designMargin, frameCss, OFFICE_DEFAULT_DESIGN, ORIGINAL_DESIGN, type FormDesign, leaveOutParts } from "@/lib/print-templates/form-design";
import { chosenColumns, defaultOptions, renderFlowDocument } from "@/lib/print-templates/render";
import type { PrintColumn, PrintDocument, PrintField, PrintLang } from "@/lib/print-templates/types";
import { localLineAmount, priceBasisLabel } from "@/lib/reports/trade-documents/line-money";
import { documentName } from "@/lib/reports/trade-documents/document-names";
import type { TradeDocumentInput, TradeLineItem, TradeParty } from "@/lib/reports/trade-documents/types";
import { invoiceQrSvg, isReal, money, num, prepareInvoiceData } from "./shared";
import type { InvoiceTemplateFlags } from "./types";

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
  const isPurchaseBill = input.docType === "purchase_invoice";
  // a branch without a company profile has its country's name in the branding: that is never printed as a company
  const company = br.legalName || (isReal(br.entityName) && br.entityName !== br.countryName ? br.entityName : "") || "";

  const party = (role: string, p: TradeParty | null | undefined, ours = false) => {
    const own = ours && !p?.other;
    const name = p?.name || (own && !isPurchaseBill ? company : p?.accountName) || "";
    const lines = [
      name || "—",
      [p?.accountCode, p?.accountName !== name ? p?.accountName : null].filter(isReal).join(" — "),
      isReal(p?.accountNumber) && p?.accountNumber !== p?.accountCode ? `${tt("account_number")}: ${p?.accountNumber}` : "",
      p?.address || (own && !isPurchaseBill ? br.address : "") || p?.country || "",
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
  ];
  const used = COLUMNS.filter((c) => c[4]);

  // ── totals ──
  const taxTotal = isReal(totals.taxAmount) ? Number(totals.taxAmount) : sum(goods, "taxAmount");
  const grand = Number(totals.grandTotal ?? totals.subTotal ?? goods.reduce((s, g) => s + (Number(g.amount) || 0), 0));
  const rate = Number(input.exchangeRate);
  const local = input.functionalCurrency;
  const foreign = rate > 0 && rate !== 1 && isReal(local) && local !== cur;
  const line = (key: string, value: unknown): PrintField[] => (isReal(value) ? [{ label: tt(key), value: `${money(value)} ${cur}` }] : []);
  const localTotal = foreign ? localLineAmount({ amount: grand }, rate, !!input.exchangeRateDivides) : null;
  const sums: NonNullable<PrintDocument["totals"]> = withPrice ? [
    ...line("subtotal", totals.subTotal), ...line("freight", totals.freight), ...line("insurance", totals.insurance),
    ...(flags.showTax && (taxTotal !== null || TAXED.includes(input.docType)) ? [{ label: taxWord, value: taxTotal === null ? "—" : `${money(taxTotal)} ${cur}` }] : []),
    { label: tt("grand_total"), value: `${money(grand)} ${cur}`, strong: true },
    ...line("advance", totals.advanceAmount), ...line("balance", totals.balanceAmount),
    ...(foreign ? [{ label: tt("exchange_rate"), value: input.exchangeRateDivides ? `1 ${local} = ${exactRate(rate)} ${cur}` : `1 ${cur} = ${exactRate(rate)} ${local}` }] : []),
    ...(localTotal !== null ? [{ label: tt("functional_total"), value: `${money(localTotal)} ${local}` }] : []),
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
  const reports = d.isContract && input.bookingReports
    ? ([["sec_transport", input.bookingReports.loading], ["col_qty", input.bookingReports.quantity], ["payment_terms", input.bookingReports.payment], ["notes", input.bookingReports.final]] as const).filter(([, v]) => isReal(v)).map(([k, v]) => `${tt(k)}: ${v}`)
    : [];

  return {
    kind: d.isPacking ? "packing-list" : "commercial-invoice",
    title: d.docTitle, number: input.docNo, date: d.docDate,
    company: { name: company, address: br.address, phone: br.phone, email: br.email, website: br.website, taxNumber: br.taxNumber, taxLabel: input.taxTerms?.taxIdLabel, logoUrl: br.logoUrl, stampUrl: br.stampUrl },
    parties: [
      party(tt(d.isPacking ? "shipper" : "seller"), input.seller, true), party(tt(d.isPacking ? "consignee" : "buyer"), input.buyer),
      ...(isReal(input.notifyParty?.name) ? [party(tt("notify_party"), input.notifyParty)] : []),
    ],
    fields,
    columns: used.map(([key, label, align, width]) => ({ key, label, align, width })),
    rows: goods.length ? goods.map((g, i) => Object.fromEntries(used.map((c) => [c[0], c[5](g, i)]))) : [{ goods: tt("no_goods") }],
    foot: goods.length > 1 ? Object.fromEntries(used.map((c) => [c[0], c[6] ?? ""])) : undefined,
    totals: sums,
    amountWords: withPrice ? (d.amountInWords ?? "").replace(/^[^:]*:\s*/, "") : null,
    bank,
    terms: reports,
    notes: isReal(input.notes) ? { label: tt(d.isContract ? "contract_terms" : "notes"), text: String(input.notes) } : { label: tt("declaration"), text: tt("declaration_text") },
    signatures: [d.signLeft, d.signRight],
    qrSvg: flags.showQr ? invoiceQrSvg(input.publicUrl, 90) : null,
  };
}

export function renderOfficeInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const chosen: FormDesign = cleanFormDesign(flags.design) ?? DEFAULT_FORM_DESIGN;
  const design = { ...chosen, design: chosen.design === ORIGINAL_DESIGN ? OFFICE_DEFAULT_DESIGN : chosen.design };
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
