/**
 * A (sales) tax invoice with a boxed layout: Shipper / Consignee, "Tax Invoice No", one goods table with weights per package, and
 * totals. The PDF text layer gives the boxes in any order (an edited invoice prints its number, rate and amount after the table), so a
 * goods row is accepted only when its figures prove each other: packages × net per package = total net, total net × rate = amount.
 * Nothing is guessed: a figure that cannot be proved stays empty for the reviewer.
 */
export type TaxInvoiceLine = {
  description: string; brand: string | null; size: string | null; hsCode: string | null;
  packages: number | null; packageUnit: string | null; grossPerPackage: number | null; netPerPackage: number | null;
  grossWeight: number | null; netWeight: number | null; rate: number | null; amount: number | null;
  /** "kg": rate × net weight = amount; "package": rate × packages = amount */
  rateBasis: "kg" | "package" | null;
};
export type TaxInvoice = {
  isTaxInvoice: boolean; taxInvoiceNo: string | null; invoiceNo: string | null; date: string | null; issuer: string | null; recipient: string | null;
  currency: string | null; paymentTerms: string | null; creditDays: number | null; deliveryPlace: string | null;
  goods: TaxInvoiceLine[]; goodsTotal: number | null; lessExpenses: number | null; vat: number | null; finalTotal: number | null;
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const num = (s: string) => Number(s.replace(/,/g, ""));
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 1e-6);
const PACK = /\b(CARTONS?|CTNS?|BAGS?|BOXES|BOX|SACKS?|BALES?|DRUMS?|CRATES?|PIECES|PCS)\b/i;
const PACK_NAME: Array<[RegExp, string]> = [[/^(carton|ctn)/i, "Cartons"], [/^(bag|sack)/i, "Bags"], [/^box/i, "Boxes"], [/^bale/i, "Bales"], [/^drum/i, "Drums"], [/^crate/i, "Crates"], [/^(piece|pcs)/i, "Pieces"]];

/** The lines under a box heading, up to the next heading. */
function block(lines: string[], heading: RegExp, max: number): string | null {
  const i = lines.findIndex((l) => heading.test(l));
  if (i < 0) return null;
  const same = clean(lines[i].replace(heading, ""));
  const out = same ? [same] : [];
  for (const l of lines.slice(i + 1, i + 1 + max)) {
    if (/:\s*$|^[A-Z][A-Za-z &()/]{2,40}:|^(FINAL DESTINATION|PRICING BASIS|S#)/.test(l)) break;
    out.push(l);
  }
  return clean(out.join(" ")) || null;
}

function goodsRow(raw: string): TaxInvoiceLine | null {
  const head = /^\s*\d{1,3}\s+([\s\S]+?)\n\s*Brand\s*\n([\s\S]*?)\n\s*Size\s*\n([\s\S]*?)(?=\b\d{6,10}\b)/i.exec(raw);
  if (!head) return null;
  const text = raw.slice(head[0].length);
  const hs = /^\s*(\d{6,10})\b/.exec(text)?.[1] ?? null;
  const body = hs ? text.slice(text.indexOf(hs) + hs.length) : text;
  const kg = [...body.matchAll(/([\d,]+(?:\.\d+)?)\s*KGS?\b/gi)].map((m) => num(m[1])).filter((n) => n > 0);
  const all = [...body.matchAll(/(?<![\d.])\d[\d,]*(?:\.\d+)?(?!\s*%)/g)].map((m) => num(m[0])).filter((n) => Number.isFinite(n) && n > 0);
  const whole = [...new Set(all.filter((n) => Number.isInteger(n)))].sort((a, b) => b - a);

  let packages: number | null = null, grossPer: number | null = null, netPer: number | null = null, gross: number | null = null, net: number | null = null;
  search: for (const q of whole) {
    if (q < 2) continue;
    for (const n of kg) for (const g of kg) {
      if (g < n) continue;
      const totalNet = kg.find((x) => x > n && near(q * n, x));
      const totalGross = kg.find((x) => x > g && near(q * g, x));
      if (totalNet === undefined || totalGross === undefined || (g === n && kg.some((x) => x > n && x < totalNet))) continue;
      [packages, netPer, grossPer, net, gross] = [q, n, g, totalNet, totalGross];
      break search;
    }
  }
  let rate: number | null = null, amount: number | null = null, basis: TaxInvoiceLine["rateBasis"] = null;
  for (const [base, kind] of [[net, "kg"], [packages, "package"]] as const) {
    if (!base || amount) continue;
    for (const r of all) {
      const a = all.find((x) => x > base && x !== gross && x !== net && near(base * r, x));
      if (a !== undefined && r !== netPer && r !== grossPer) { rate = r; amount = a; basis = kind; break; }
    }
  }
  const unit = PACK.exec(body)?.[1] ?? null;
  const named = (v: string) => { const c = clean(v); return !c || /^not specified$|^-$|^n\/?a$/i.test(c) ? null : c; };
  return {
    description: clean(head[1]), brand: named(head[2]), size: named(head[3]), hsCode: hs,
    packages, packageUnit: unit ? PACK_NAME.find(([re]) => re.test(unit))?.[1] ?? unit : null,
    grossPerPackage: grossPer, netPerPackage: netPer, grossWeight: gross, netWeight: net, rate, amount, rateBasis: basis,
  };
}

export function parseTaxInvoice(text: string): TaxInvoice {
  const t = text.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
  const none: TaxInvoice = { isTaxInvoice: false, taxInvoiceNo: null, invoiceNo: null, date: null, issuer: null, recipient: null, currency: null, paymentTerms: null, creditDays: null, deliveryPlace: null, goods: [], goodsTotal: null, lessExpenses: null, vat: null, finalTotal: null };
  const issuer = block(lines, /^(?:shipper|supplier|seller|from)\s*(?:\([^)]*\))?\s*:/i, 1);
  const recipient = block(lines, /^(?:consignee|bill to|sold to|customer|buyer)\s*(?:\([^)]*\))?\s*:/i, 3);
  if (!/tax invoice/i.test(t) || !issuer || !recipient) return none;

  const rows = t.split(/\n(?=\s*\d{1,3} [A-Z][^\n]*\n(?:[^\n]*\n){0,3}?\s*Brand\s*\n)/).slice(1).map((r) => r.split(/\nTOTAL AMOUNT/i)[0]);
  const goods = rows.map(goodsRow).filter((g): g is TaxInvoiceLine => Boolean(g));
  const money = (label: string) => {
    const m = new RegExp(`${label}[^\\n\\d]*(?:\\([^)]*\\))?\\s*(?:[A-Z]{3})?\\s*([\\d,]+\\.\\d{2})`, "i").exec(t);
    return m ? num(m[1]) : null;
  };
  const taxInvoiceNo = /tax invoice no\.?\s*:\s*([A-Z]{1,6}[/-]\d[\w/-]*)/i.exec(t)?.[1] ?? /^([A-Z]{1,6}\/\d{1,8}\/\d{4})$/m.exec(t)?.[1] ?? null;
  const middle = /\/(\d{1,8})\//.exec(taxInvoiceNo ?? "")?.[1] ?? null;
  const invoiceNo = /(?:^|\n)\s*invoice no\.?\s*:\s*(\d{1,10})\s*(?:\n|$)/i.exec(t)?.[1] ?? (middle && new RegExp(`^${middle}$`, "m").test(t) ? middle : null);
  const d = /(?:invoice )?date\s*:\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/i.exec(t);
  const terms = /payment terms?\s*[:\-–]\s*([^\n]{3,60})/i.exec(t)?.[1] ?? null;
  const days = /(\d{1,3})\s*days?\s*(?:credit|from)/i.exec(t)?.[1];
  return {
    isTaxInvoice: true, taxInvoiceNo, invoiceNo, issuer, recipient,
    date: d ? `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : null,
    currency: /final total\s+([A-Z]{3})\b/i.exec(t)?.[1]?.toUpperCase() ?? /\b(AED|USD|PKR|EUR|SAR|INR|CNY)\b/.exec(t)?.[1] ?? null,
    paymentTerms: terms ? clean(terms) : null, creditDays: days ? Number(days) : null,
    deliveryPlace: block(lines, /^place of delivery\s*:/i, 1),
    goods, goodsTotal: money("total amount"), lessExpenses: money("less\\s*:?\\s*expenses"), vat: money("total vat"), finalTotal: money("final total"),
  };
}
