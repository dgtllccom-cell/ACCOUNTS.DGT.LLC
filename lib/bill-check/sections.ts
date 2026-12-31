/**
 * The tables of Journal Bill Checking as plain data, so the screen and the A4 print are drawn from the same columns and cells.
 * Labels come from lib/i18n/ui.ts (jbc.*); names, numbers, serials and amounts are the bill's own and are not translated.
 */
import { leftOf, minus, runningBalance, sumQty, type Account, type BillCheck, type CheckGoods, type Party, type Qty } from "./model";

export type Tr = (key: string, fallback: string) => string;
export type Tone = "green" | "yellow" | "blue" | "red" | "violet";
export type Line = { t: string; label?: string; bold?: boolean; muted?: boolean; tag?: "DR" | "CR"; tone?: Tone; open?: boolean; title?: string; bar?: number; color?: string; nowrap?: boolean; /** an element of the page itself (screen only) */ node?: unknown };
export type Cell = Line[];
export type Column = { key: string; label: string; w: number; num?: boolean; bg?: string; /** hidden until the user adds it in Settings */ off?: boolean };
export type Row = { id?: string; href?: string; edit?: string; bg?: string; cells: Cell[] };
export type Section = { id: string; title: string; count?: number; band?: { title: string; sub: string }; head: string; columns: Column[]; rows: Row[]; empty: string; actions: boolean };

export const HEAD = { purchase: "#1b2f7a", sales: "#0f5a43", payment: "#7a3b0a" } as const;
const BG = { blue: "#eaf5fe", orange: "#fdf1e4", dr: "#e8f0fe", cr: "#dcf5e6", green: "#e9f9f0" } as const;
export const DASH = "—";

export const isSale = (c: BillCheck) => c.row.kind === "sales_booking" || c.row.kind === "local_sales";
export const isLocal = (c: BillCheck) => c.row.kind === "local_purchase" || c.row.kind === "local_sales";
export const headOf = (c: BillCheck) => (isSale(c) ? HEAD.sales : HEAD.purchase);

export const nf = (v: number | null | undefined) => (v === null || v === undefined ? DASH : new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(v));
export const mf = (v: number | null | undefined) => (v === null || v === undefined ? DASH : new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
const cash = (cur: string, v: number | null | undefined) => (v === null || v === undefined ? DASH : `${cur} ${mf(v)}`.trim());
export function dateText(iso: string, lang: string): string {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return iso || DASH;
  const p = new Intl.DateTimeFormat(`${lang}-u-ca-gregory-nu-latn`, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).formatToParts(new Date(`${iso}T00:00:00Z`));
  const g = (type: string) => p.find((x) => x.type === type)?.value ?? "";
  return `${g("day")}-${g("month").replace(/\.$/, "")}-${g("year")}`;
}

const b = (t: string | null | undefined, more: Partial<Line> = {}): Line => ({ t: t || DASH, bold: true, ...more });
const p = (t: string | null | undefined): Line[] => (t ? [{ t, muted: true }] : []);
const plain = (t: string | null | undefined): Cell => [{ t: t || DASH }];
const gn = (tr: Tr, q: Qty): Line[] => [{ label: tr("g_short", "G"), t: nf(q.gross), bold: true }, { label: tr("n_short", "N"), t: nf(q.net), bold: true }];
const unitOf = (say: Say, u: string) => (u ? say.value(u) : "");
const qtyCell = (say: Say, q: Qty): Cell => [b(nf(q.qty)), ...p(unitOf(say, q.unit))];
const fullQty = (say: Say, q: Qty | null): Cell => (q ? [b(`${nf(q.qty)} ${unitOf(say, q.unit)}`.trim()), ...gn(say.tr, q)] : plain(""));
export const account = (a: Account, tag?: "DR" | "CR"): Cell => [b(a.name || a.code, { tag }), ...p(a.name ? a.code : "")];

export type Say = { tr: Tr; lang: string; /** a stored status, unit or type in the viewer's language */ value: (v: string) => string };

export const kindName = (c: BillCheck, tr: Tr) => ({
  purchase_booking: tr("purchase_booking", "Purchase Booking"), local_purchase: tr("local_purchase", "Local Purchase"),
  sales_booking: tr("sales_booking", "Sales Booking"), local_sales: tr("local_sales", "Local Sales"),
})[c.row.kind];

/** Paid and balance of the bill: from the payments themselves when every one can be counted, else as kept on the bill. */
export function paidOf(c: BillCheck) {
  const run = runningBalance(c.row.bill.total, c.payments), left = run.length ? run[run.length - 1] : null;
  const balance = left === null ? c.row.bill.remaining : Math.max(0, left), total = c.row.bill.total;
  const paid = Math.round((total - balance) * 100) / 100;
  return { paid, balance, pct: total > 0 ? Math.round((paid / total) * 100) : 0 };
}
export function payText(c: BillCheck, tr: Tr) {
  const x = paidOf(c);
  return x.paid <= 0.005 ? tr("unpaid", "Unpaid") : x.balance <= 0.005 ? tr("fully_paid", "Fully paid") : `${tr("partly_paid", "Partly paid")}, ${x.pct}%`;
}

const amountCell = (g: Pick<CheckGoods, "currency" | "amount" | "final">): Cell => [b(cash(g.currency, g.amount)), ...(g.final ? p(cash(g.final.currency, g.final.amount)) : [])];
const priceCell = (tr: Tr, g: Pick<CheckGoods, "currency" | "price" | "perUnit" | "q">): Cell => (g.price === null ? plain("") : [b(`${g.currency} ${nf(g.price)}`), ...p(g.perUnit ? tr("per_unit", "per unit") : tr("per_kg", "per KG"))]);

/** What was loaded and what is still to load, per unit. */
export const loadedOf = (c: BillCheck) => { const all = sumQty(c.goods.map((g) => g.q)), used = sumQty(c.loads.map((l) => l.q).filter((q) => q.qty)); return { all, loaded: all.map((a) => used.find((u) => u.unit.toLowerCase() === a.unit.toLowerCase()) ?? { qty: 0, unit: a.unit, gross: 0, net: 0 }), left: leftOf(all, used) }; };

export type StripPart = { label: string; list: Qty[]; bg: string; soft: string; ink: string };
export function stripOf(c: BillCheck, tr: Tr): StripPart[] {
  const { all, loaded, left } = loadedOf(c);
  const first = { label: isSale(c) ? tr("this_sale", "This sale") : tr("quantity", "Quantity"), list: all, bg: "#1b2660", soft: "#ffffff", ink: "#0f1b33" };
  if (c.soldTotal) {
    const sold = c.soldTotal.length ? c.soldTotal : all.map((a) => ({ qty: 0, unit: a.unit, gross: 0, net: 0 }));
    return [first, { label: tr("sold", "Sold"), list: sold, bg: "#1d4ed8", soft: "#eef3fe", ink: "#1a3fae" }, { label: tr("remaining_balance", "Remaining balance"), list: leftOf(all, sold), bg: "#14743a", soft: "#e3f6ea", ink: "#0d5132" }];
  }
  return [first, { label: tr("loaded", "Loaded"), list: loaded, bg: "#1d4ed8", soft: "#eef3fe", ink: "#1a3fae" }, { label: tr("left_to_load", "Remaining to load"), list: left, bg: "#14743a", soft: "#e3f6ea", ink: "#0d5132" }];
}

export type Card = { title: string; tag?: "DR" | "CR"; bg: string; soft: string; name: string; code: string; rows: [string, string][] };
export function cardsOf(c: BillCheck, say: Say): Card[] {
  const { tr, lang } = say, r = c.row, sale = isSale(c), money = paidOf(c), cur = r.bill.currency;
  const rate = c.goods.find((g) => g.rate)?.rate ?? "", final = c.goods.every((g) => g.final) && c.goods.length ? { currency: c.goods[0].final!.currency, amount: c.goods.reduce((s, g) => s + g.final!.amount, 0) } : null;
  const own = c.goods.every((g) => g.amount !== null && g.currency === c.goods[0].currency) && c.goods.length ? { currency: c.goods[0].currency, amount: c.goods.reduce((s, g) => s + (g.amount ?? 0), 0) } : { currency: cur, amount: r.bill.total };
  const party = (a: Party): [string, string][] => [
    [tr("company_name", "Company Name"), a.company], [tr("country_currency", "Country / Currency"), [a.country, a.currency].filter(Boolean).join(" / ")], [tr("tax_no", "Reg. / Tax No."), a.taxNo],
    [tr("contact_person", "Contact Person"), a.person], [tr("phone_email", "Phone / Email"), a.contact], [tr("address", "Registered Address"), a.address],
  ];
  const stage: Record<string, string> = { pending: tr("st_pending", "Pending"), loading: tr("st_loading", "At loading"), at_sea: tr("st_sea", "At sea"), on_road: tr("st_road", "On road"), in_transit: tr("st_transit", "In transit"), in_store: tr("st_store", "In store"), out: tr("st_out", "Gone out") };
  return [
    { title: tr("bill_details", "Bill details"), bg: "#1b2660", soft: "#e9edfa", name: r.bookingNo, code: dateText(r.date, lang), rows: [
      [tr("type_branch", "Bill Type / Branch"), [kindName(c, tr), r.branchName].filter(Boolean).join(" / ")], [tr("serial", "Serial"), [r.superSerial, r.countrySerial, r.branchSerial].filter(Boolean).join(" · ")],
      [`${sale ? tr("sales_amount", "Sales Amount") : tr("purchase_amount", "Purchase Amount")}${rate ? ` / ${tr("ex_rate", "EX Rate")}` : ""}`, `${cash(own.currency, own.amount)}${rate ? ` / ${rate}` : ""}`],
      [tr("final_amount", "Final Amount"), final ? cash(final.currency, final.amount) : cash(cur, r.bill.total)], [tr("paid_balance", "Paid / Balance"), `${cash(cur, money.paid)} / ${mf(money.balance)}`],
      [tr("payment", "Payment"), payText(c, tr)], [tr("goods_now", "Goods now"), stage[r.goods.stage] + (r.goods.eta ? `, ${tr("eta", "ETA")} ${dateText(r.goods.eta, lang)}` : "")],
    ] },
    { title: tr("purchase_account", "Purchase Account"), tag: "DR", bg: "#1d4ed8", soft: "#e8f0fe", name: c.dr.name, code: c.dr.code, rows: party(c.dr) },
    { title: tr("sales_account", "Sales Account"), tag: "CR", bg: "#14743a", soft: "#e8f5ed", name: c.cr.name, code: c.cr.code, rows: party(c.cr) },
  ];
}

const editLoad = (c: BillCheck) => ({
  purchase_booking: `/dashboard/purchase/loading-form?purchaseOrderNo=${encodeURIComponent(c.row.bookingNo)}`, local_purchase: "/dashboard/purchase/local-purchase-loading",
  sales_booking: `/dashboard/sales/sales-loading?orderId=${encodeURIComponent(c.row.id)}`, local_sales: `/dashboard/sales/sales-loading?source=local&orderId=${encodeURIComponent(c.row.id)}`,
})[c.row.kind];
const editPay = (c: BillCheck) => ({
  purchase_booking: "/dashboard/journal/purchase-order-payment/history?source=booking", local_purchase: "/dashboard/journal/purchase-order-payment/history?source=local",
  sales_booking: "/dashboard/journal/sales-order-payment/history?source=booking", local_sales: "/dashboard/journal/sales-order-payment/history?source=local",
})[c.row.kind];

const PAY_KIND = (tr: Tr): Record<string, string> => ({ advance: tr("pk_advance", "Advance Payment"), remaining: tr("pk_remaining", "Remaining Payment"), final: tr("pk_final", "Final Payment"), credit: tr("pk_credit", "Credit Settlement") });
const good = (v: string): Tone => (/receiv|arriv|complet|full/i.test(v) ? "green" : /draft|pending|cancel/i.test(v) ? "yellow" : "blue");

export function sectionsOf(c: BillCheck, say: Say): Section[] {
  const { tr, lang } = say, sale = isSale(c), local = isLocal(c), head = headOf(c), r = c.row, wh = c.sales !== null, d = (v: string) => dateText(v, lang);
  const other = sale ? c.dr : c.cr;
  const goods: Section = {
    id: "goods", title: tr("goods", "Goods"), count: c.goods.length, head, actions: true, empty: tr("no_goods", "No goods on this bill."),
    columns: [
      { key: "no", label: tr("no", "No."), w: 3.6 }, { key: "name", label: tr("goods_name", "Goods Name (Brand / Size)"), w: 12 }, { key: "hs", label: tr("hs", "HS Code"), w: 7 }, { key: "origin", label: tr("origin", "Origin"), w: 9 },
      ...(sale ? [{ key: "lot", label: tr("lot", "Lot Name"), w: 9 }] : []), { key: "qty", label: tr("qty", "Qty (Unit)"), w: 8, num: true }, { key: "gn", label: tr("gn", "G.W / N.W KG"), w: 9.6 }, { key: "price", label: tr("price", "Price"), w: 7.5, num: true },
      { key: "amount", label: sale ? tr("sales_amount", "Sales Amount") : tr("purchase_amount", "Purchase Amount"), w: 11, num: true }, { key: "loaded", label: tr("loaded_so_far", "Loaded so far"), w: 9.5, bg: BG.blue }, { key: "left", label: tr("not_loaded", "Not loaded"), w: 9.5, bg: BG.orange },
      ...(wh ? [{ key: "sold", label: tr("sold", "Sold"), w: 9.5, bg: BG.dr }, { key: "stock", label: tr("remaining_balance", "Remaining balance"), w: 10, bg: BG.cr }] : []),
      { key: "rate", label: tr("ex_rate", "EX Rate"), w: 6, num: true, off: true }, { key: "final", label: tr("final_amount", "Final Amount"), w: 10, num: true, off: true },
      { key: "party", label: sale ? tr("customer", "Customer") : tr("supplier", "Supplier"), w: 13, off: true }, { key: "bill", label: tr("bill_date", "Bill No. / Date"), w: 10, off: true },
    ],
    rows: c.goods.map((g, i) => ({ id: `goods:${i}`, edit: r.editHref, cells: [
      plain(String(i + 1)), [b(g.name, { open: true }), ...p(g.brand), ...p(g.size)], plain(g.hs), plain(g.origin), ...(sale ? [plain(g.lot)] : []), qtyCell(say, g.q), gn(tr, g.q), priceCell(tr, g), amountCell(g),
      fullQty(say, g.loaded), fullQty(say, g.loaded && minus(g.q, g.loaded)), ...(wh ? [fullQty(say, g.sold), fullQty(say, g.sold && minus(g.q, g.sold))] : []),
      plain(g.rate), [b(g.final ? cash(g.final.currency, g.final.amount) : cash(g.currency, g.amount))], account(other), [b(r.bookingNo), ...p(d(r.date))],
    ] })),
  };
  // Remaining to load after each loading, in the order they were made.
  const total = sumQty(c.goods.map((g) => g.q)), soFar: Qty[] = [];
  const steps = c.loads.map((l) => { soFar.push(l.q); const u = l.q.unit.toLowerCase(), done = sumQty(soFar).find((q) => q.unit.toLowerCase() === u), all = total.find((q) => q.unit.toLowerCase() === u); return { done: done ?? null, left: all && done ? minus(all, done) : null }; });
  const short = (q: Qty | null): Cell => (q ? [b(`${nf(q.qty)} ${unitOf(say, q.unit)}`.trim())] : plain(""));
  const loads: Section = {
    id: "loads", title: tr("loadings", "Loadings"), count: c.loads.length, head, actions: true,
    empty: tr("no_loading", "No loading entry yet.") + (r.route?.fromCountry || r.route?.toCountry ? ` ${tr("route", "Route on the booking")}: ${[r.route.fromCountry, r.route.fromPort].filter(Boolean).join(", ") || DASH} → ${[r.route.toCountry, r.route.toPort].filter(Boolean).join(", ") || DASH}` : ""),
    columns: [
      { key: "no", label: tr("loading_no", "Loading No. / Date"), w: 10.5 },
      ...(local ? [{ key: "truck", label: tr("truck", "Truck #"), w: 8 }, { key: "driver", label: tr("driver_mode", "Driver / Phone"), w: 9.5 }] : [{ key: "bl", label: tr("bl_vessel", "B/L No. / Vessel"), w: 9.5 }, { key: "box", label: tr("container_seal", "Container No. / Seal"), w: 11 }]),
      { key: "goods", label: tr("goods_only", "Goods Name"), w: 9.5 }, { key: "qty", label: tr("qty", "Qty (Unit)"), w: 8, num: true }, { key: "gn", label: tr("gn", "G.W / N.W KG"), w: 9.5 },
      { key: "from", label: local ? (sale ? tr("from_warehouse", "From Warehouse") : tr("from", "From")) : tr("loading_place", "Loading Country / Port"), w: 13, bg: BG.blue },
      { key: "to", label: local ? (sale ? tr("to_customer", "Delivered to Customer") : tr("to_warehouse", "To Warehouse")) : tr("received_place", "Received Country / Port"), w: 13, bg: BG.green },
      { key: "done", label: tr("total_loaded", "Total loaded"), w: 9, off: !local }, { key: "left", label: tr("left_to_load", "Remaining to load"), w: 9, bg: BG.orange }, { key: "status", label: tr("status", "Status"), w: 8 },
      { key: "received", label: tr("received_date", "Received date"), w: 9, off: true }, { key: "mode", label: tr("mode", "Transport Mode"), w: 8, off: true },
      ...(local ? [{ key: "box", label: tr("container_seal", "Container No. / Seal"), w: 11, off: true }] : [{ key: "truck", label: tr("truck", "Truck #"), w: 8, off: true }, { key: "driver", label: tr("driver_mode", "Driver / Phone"), w: 9.5, off: true }]),
    ],
    rows: c.loads.map((l, i) => {
      const truck = plain(l.truck), driver: Cell = [{ t: l.driver || l.phone || DASH }, ...p(l.driver ? l.phone : "")], box: Cell = [b(l.container), ...p(l.seal)];
      return { id: `loads:${i}`, edit: editLoad(c), cells: [
        [b(`${tr("loading_n", "Loading")} ${i + 1}`, { open: true }), ...p(l.no), ...p(d(l.date))], ...(local ? [truck, driver] : [[b(l.bl), ...p(l.vessel)], box]), [b(l.goods)], qtyCell(say, l.q), gn(tr, l.q),
        [b(l.from), ...p(l.fromSub)], [b(l.to), ...p(l.toSub)], short(steps[i].done), short(steps[i].left), l.status ? [{ t: say.value(l.status), tone: good(l.status) }] : plain(""),
        plain(l.received ? d(l.received) : ""), plain(l.mode && say.value(l.mode)), ...(local ? [box] : [truck, driver]),
      ] };
    }),
  };
  const out = [goods, loads];
  if (wh) {
    const s = c.sales!, sold = c.soldTotal ?? [], linked = sumQty(s.map((x) => x.q)), gap = leftOf(sold, linked).filter((q) => (q.qty ?? 0) > 0), left = leftOf(total, sold.length ? sold : total.map((q) => ({ qty: 0, unit: q.unit, gross: 0, net: 0 }))).filter((q) => (q.qty ?? 0) > 0);
    const names = [...new Set(c.goods.map((g) => g.name))].join(", "), none: Cell = plain("");
    const extra = (title: string, q: Qty, tone: Tone, status: string, bg: string): Row => ({ bg, cells: [[b(title)], none, [b(names)], none, qtyCell(say, q), gn(tr, q), none, none, none, none, [{ t: status, tone }], none] });
    out.push({
      id: "sales", title: tr("sold_not_sold", "Sold and not sold"), count: s.length, head: HEAD.sales, actions: true, empty: tr("no_sales", "Nothing sold from this bill yet."),
      band: { title: tr("sales_of_bill", "Sales of this bill"), sub: s.length ? `${s.length}` : tr("no_sales", "Nothing sold from this bill yet.") },
      columns: [
        { key: "no", label: tr("sale_date", "Sale Entry / Date"), w: 10.5 }, { key: "party", label: tr("customer_dr", "Customer (DR)"), w: 13 }, { key: "goods", label: tr("goods_only", "Goods Name"), w: 9.5 }, { key: "lot", label: tr("lot", "Lot Name"), w: 9 },
        { key: "qty", label: tr("qty", "Qty (Unit)"), w: 8, num: true }, { key: "gn", label: tr("gn", "G.W / N.W KG"), w: 9.5 }, { key: "price", label: tr("price", "Price"), w: 7.5, num: true }, { key: "amount", label: tr("sales_final", "Sales / Final Amount"), w: 11, num: true },
        { key: "rate", label: tr("ex_rate", "EX Rate"), w: 6, num: true }, { key: "pay", label: tr("payment", "Payment"), w: 9 }, { key: "status", label: tr("transfer", "Transfer"), w: 10 }, { key: "size", label: tr("size", "Size"), w: 8, off: true },
      ],
      rows: [...s.map((x, i) => ({ id: `sales:${i}`, href: x.href, cells: [
        [b(x.no, { open: true }), ...p(d(x.date))], account(x.customer), [b(x.goods), ...p(x.brand)], plain(x.lot), qtyCell(say, x.q), gn(tr, x.q), priceCell(tr, { ...x, perUnit: false }), amountCell(x), plain(x.rate), plain(x.payment && say.value(x.payment)),
        [{ t: x.posted ? tr("transferred", "Transferred") : tr("awaiting", "Awaiting Transfer"), tone: (x.posted ? "green" : "yellow") as Tone }], plain(x.size),
      ] })), ...gap.map((q) => extra(tr("sold_no_entry", "Sold from stock"), q, "blue", tr("no_sale_entry", "Sale entry not linked"), "#eef3fe")), ...(sold.length || !s.length ? left.map((q) => extra(tr("not_sold_yet", "Not sold yet"), q, "yellow", tr("not_sold", "Not sold"), "#effaf3")) : [])],
    });
    return out;
  }
  const run = runningBalance(r.bill.total, c.payments), kinds = PAY_KIND(tr), cur = r.bill.currency;
  out.push({
    id: "entry", title: tr("entry", "Account entry (CR / DR)"), count: c.entries.length, head, actions: false, empty: tr("no_entry", "No entry posted yet."),
    columns: [{ key: "type", label: tr("cr_dr", "CR / DR"), w: 6 }, { key: "serial", label: tr("serial_no", "Serial no."), w: 10 }, { key: "code", label: tr("account_no", "Account No."), w: 12 }, { key: "name", label: tr("account_name", "Account Name"), w: 22 }, { key: "details", label: tr("details", "Details"), w: 21 },
      { key: "dr", label: tr("dr", "DR"), w: 12, num: true, bg: BG.dr }, { key: "cr", label: tr("cr", "CR"), w: 12, num: true, bg: BG.cr }, { key: "date", label: tr("date", "Date"), w: 9.5 }],
    rows: c.entries.map((e) => ({ cells: [[{ t: "", tag: e.type }], plain(e.serial || tr("not_posted", "Not posted")), [b(e.account.code)], [b(e.account.name)], plain(e.details), e.type === "DR" ? [b(cash(e.currency, e.amount))] : plain(""), e.type === "CR" ? [b(cash(e.currency, e.amount))] : plain(""), plain(d(e.date))] })),
  }, {
    id: "payments", title: tr("payments", "Payments"), count: c.payments.length, head: HEAD.payment, actions: true, empty: `${tr("no_payment", "No payment has been entered for this bill yet.")} ${tr("balance", "Balance")}: ${cash(cur, paidOf(c).balance)}`,
    columns: [
      { key: "no", label: tr("payment_no", "Payment No. / Date"), w: 12 }, { key: "user", label: tr("user", "User name"), w: 10 }, { key: "dr", label: tr("dr_account", "DR account"), w: 14.5 }, { key: "cr", label: tr("cr_account", "CR account"), w: 14.5 }, { key: "roz", label: tr("roz_serial", "Roznamcha serial"), w: 9.5 },
      { key: "kind", label: tr("type_details", "Payment type / Details"), w: 16 }, { key: "paid", label: tr("paid", "Paid"), w: 11, num: true, bg: BG.cr }, { key: "balance", label: tr("balance", "Balance"), w: 11, num: true, bg: BG.orange }, { key: "status", label: tr("status", "Status"), w: 7.5 }, { key: "rate", label: tr("ex_rate", "EX Rate"), w: 6, num: true, off: true }, { key: "method", label: tr("method", "Payment method"), w: 9, off: true },
    ],
    rows: c.payments.map((x, i) => ({ id: `payments:${i}`, edit: editPay(c), cells: [
      [b(`${tr("payment_n", "Payment")} ${i + 1}`, { open: true }), ...p(x.serial), ...p(d(x.date))], plain(x.user), account(x.dr), account(x.cr), plain(x.roznamcha), [b(kinds[x.kind] ?? say.value(x.kind)), ...p(x.details)],
      [b(cash(x.currency, x.amount)), ...(x.applied !== null && x.currency !== cur ? p(cash(cur, x.applied)) : [])], [b(cash(cur, run[i]))], [{ t: tr("posted", "Posted"), tone: "green" as Tone }], plain(x.rate && x.rate !== 1 ? nf(x.rate) : ""), plain(x.method && say.value(x.method)),
    ] })),
  });
  return out;
}

export function transfersOf(c: BillCheck, say: Say) {
  const { tr, lang } = say, names = { purchase: tr("purchase_account", "Purchase Account"), sales: tr("sales_account", "Sales Account"), roznamcha: tr("roznamcha", "Roznamcha"), journal: tr("ps_journal", "P/S Journal"), warehouse: tr("warehouse", "Warehouse") };
  return c.transfers.map((t) => ({ name: names[t.key], done: t.done, status: t.done ? tr("transferred", "Transferred") : tr("awaiting", "Awaiting Transfer"), no: `${tr("transfer_no", "Transfer No.")} ${t.no || DASH}`, date: `${tr("date", "Date")} ${t.date ? dateText(t.date, lang) : DASH}` }));
}
