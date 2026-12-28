/**
 * The transfer window of a Sales Booking, a Local Sale and a Purchase Booking (owner's approved demo, 28-Dec-2026): one template for
 * all of them. Four cards (bill, the two accounts, payment), the goods, the loading / payment / goods reports, the final contract
 * report, the loadings and payments, and what is written to DR and CR. Pure: it only arranges figures the screen already has.
 */
import type { RecordRow, RecordSection, RecordView } from "@/lib/reports/record-print";

type W = (key: string, english: string) => string;
export type TransferAccount = { role: string; name?: string | null; code?: string | null; rows: RecordRow[] };
export type TransferGoods = { name: string; detail?: string; hs?: string; origin?: string; quantity: number; unit: string; gross: number; net: number; price?: string; amount: number; final: number };
export type TransferBill = {
  title: string; no: string; date: string; billRows: RecordRow[]; debit: TransferAccount; credit: TransferAccount;
  currency: string; finalCurrency: string; rate: string; total: number; totalFinal: number;
  condition: string; advance?: { percent: number; amount: number; due?: string | null } | null; paid: number; remaining: number; restDue?: string | null; method?: string | null; taxRows?: RecordRow[];
  goods: TransferGoods[];
  from: { place?: string | null; date?: string | null }; to: { place?: string | null; date?: string | null };
  loadings: Array<{ no: string; container?: string | null; truck?: string | null; date?: string | null; quantity: number; net?: number | null; received: string }>; loadedQty: number; where?: string;
  payments: Array<{ date?: string | null; kind: string; serial?: string | null; debit?: string | null; credit?: string | null; amount: number; final?: number | null }>;
  reports: { loading?: string; quantity?: string; payment?: string; final?: string };
  extra?: RecordSection[];
  posted: { mark: string; unsure?: boolean; at?: string; by?: string; drNo?: string; crNo?: string } | null;
  /** posted amounts when they are known; else the bill's own final amount */ debitFinal?: number | null; creditFinal?: number | null;
};

const fig = (x: number) => Number(x || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const transferMoney = (x: number | null | undefined) => Number(x || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = transferMoney;
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const pct = (part: number, whole: number) => `${Math.round(share(part, whole))}%`;

const kindWord = (w: W, k: string) => { const [first, ...rest] = k.split(", "), word = { advance: w("advance", "Advance"), remaining: w("remaining", "Remaining"), credit: w("on_credit", "Credit"), cash: w("in_cash", "Cash") }[first.toLowerCase()]; return [word ?? first, ...rest].join(", "); };
export function transferView(w: W, b: TransferBill): RecordView {
  const two = b.currency !== b.finalCurrency, cur = (x: number, code = b.currency) => `${code} ${money(x)}`.trim(), unit = b.goods.find((g) => g.unit)?.unit ?? "";
  const qty = b.goods.reduce((s, g) => s + g.quantity, 0), gross = b.goods.reduce((s, g) => s + g.gross, 0), net = b.goods.reduce((s, g) => s + g.net, 0), left = Math.max(0, qty - b.loadedQty), q = (x: number) => `${fig(x)} ${unit}`.trim();
  const wait = w("after_transfer", "After transfer"), done = b.posted, mark = done ? { tag: done.mark, c: done.unsure ? "y" as const : "g" as const } : { tag: w("not_transferred", "Not transferred yet"), c: "y" as const };
  const account = (a: TransferAccount, tag: "DR" | "CR") => ({ title: a.role, tag, c: tag === "DR" ? "dr" as const : "cr" as const, main: a.name || a.code || w("not_written", "Not written on the bill"), under: a.name && a.code ? a.code : "", rows: a.rows.filter(([, v]) => v != null && v !== "" && v !== "—") });
  const dash = (v?: string | null) => v || "—", hasPrice = b.goods.some((g) => g.price);
  const terms: RecordRow[] = [...(b.advance ? [[`${w("advance", "Advance")} ${b.advance.percent}%`, money(b.advance.amount)] as const] : []), [w("paid_so_far", "Paid so far"), money(b.paid)], [w("remaining", "Remaining"), money(b.remaining)]];
  const sections: RecordSection[] = [
    { key: "cards", title: w("cards", "Bill and accounts"), cards: [
      { title: w("bill_branch", "Bill and branch"), c: "bl", main: b.no, under: b.date ? `${w("bill_date", "Bill date")} ${b.date}` : "", rows: b.billRows.filter(([, v]) => v != null && v !== "" && v !== "—") },
      account(b.debit, "DR"), account(b.credit, "CR"),
      { title: w("payment", "Payment"), c: "am", main: cur(b.totalFinal, b.finalCurrency), under: two ? `${cur(b.total)} ${b.rate}` : w("bill_total", "Bill total"), rows: [[w("condition", "Condition"), b.condition], ...(b.taxRows ?? []), ...terms.map(([k, v]) => [two ? `${k} (${b.currency})` : k, v] as const)], bar: [[w("paid", "Paid"), share(b.paid, b.total), "#15803d", pct(b.paid, b.total)], [w("left", "Left"), share(b.remaining, b.total), "#e2b48a", pct(b.remaining, b.total)]] },
    ] },
    { key: "goods", title: w("goods", "Goods"), table: {
      cols: [["#"], [w("goods", "Goods")], [w("origin", "Origin")], [w("quantity", "Quantity"), 1], [w("gross_kg", "Gross (kg)"), 1], [w("net_kg", "Net (kg)"), 1], ...(hasPrice ? [[w("price", "Price"), 1] as const] : []), [`${w("amount", "Amount")} (${b.currency})`, 1], ...(two ? [[`${w("final", "Final")} (${b.finalCurrency})`, 1] as const] : [])],
      rows: b.goods.map((g, i) => [String(i + 1), [g.name || "—", g.detail, g.hs ? `HS ${g.hs}` : ""], g.origin || "—", [fig(g.quantity), g.unit], fig(g.gross), fig(g.net), ...(hasPrice ? [g.price || "—"] : []), [money(g.amount)], ...(two ? [[money(g.final)]] : [])]),
      foot: ["", w("total", "Total"), "", fig(qty), fig(gross), fig(net), ...(hasPrice ? [""] : []), money(b.total), ...(two ? [money(b.totalFinal)] : [])], empty: w("no_goods", "No goods are saved on this bill"),
    } },
    { key: "three", title: w("reports", "Reports"), reports: [
      { key: "load", ic: "load", title: w("loading_report", "Loading report"), legs: [[w("loading", "Loading"), [[w("place", "Place"), dash(b.from.place)], [w("date", "Date"), dash(b.from.date)]]], [w("receiving", "Receiving"), [[w("place", "Place"), dash(b.to.place)], [w("date", "Date"), dash(b.to.date)]]]],
        bar: [[w("loaded", "Loaded"), share(b.loadedQty, qty), "#1d4ed8", fig(b.loadedQty)], [w("not_loaded", "Not loaded"), share(left, qty), "#cbd5e1", fig(left)]], noteTitle: w("loading_remarks", "Loading remarks"), note: b.reports.loading || b.where },
      { key: "pay", ic: "pay", title: w("payment_report", "Payment report"), legs: [["", [[w("condition", "Condition"), b.condition], ...(b.method ? [[w("method", "Payment method"), b.method] as const] : []), [w("total_amount", "Total amount"), cur(b.total)], ...(two ? [[w("final_amount", "Final amount"), cur(b.totalFinal, b.finalCurrency)] as const] : []), ...(b.advance ? [[w("advance", "Advance"), cur(b.advance.amount)] as const, ...(b.advance.due ? [[w("advance_due", "Advance due"), b.advance.due] as const] : [])] : []), [w("remaining", "Remaining"), cur(b.remaining)], [w("balance_due", "Balance due"), dash(b.restDue)]]]],
        ...(b.advance ? { bar: [[w("advance", "Advance"), b.advance.percent, "#d97706", `${b.advance.percent}%`], [w("later", "Later"), 100 - b.advance.percent, "#cbd5e1", `${100 - b.advance.percent}%`]] as const } : {}), noteTitle: w("payment_remarks", "Payment remarks"), note: b.reports.payment },
      { key: "stock", ic: "stock", title: w("goods_report", "Goods report"), legs: [["", [[w("goods_kinds", "Kinds of goods"), b.goods.length], [w("total_quantity", "Total quantity"), q(qty)], [w("gross_weight", "Gross weight"), `${fig(gross)} kg`], [w("net_weight", "Net weight"), `${fig(net)} kg`], [w("left_to_load", "Left to load"), q(left)]]]],
        ...(b.goods.length > 1 ? { bar: b.goods.slice(0, 4).map((g, i) => [g.name, share(g.quantity, qty), ["#12325e", "#5b8bd0", "#15803d", "#d97706"][i], fig(g.quantity)] as const) } : {}), noteTitle: w("goods_remarks", "Goods remarks"), note: b.reports.quantity },
    ] },
    ...(b.reports.final ? [{ key: "final", title: w("final_contract", "Final contract report"), text: b.reports.final }] : []),
    ...(b.extra ?? []),
    { key: "loadings", title: w("loadings", "Loadings and containers"), table: { cols: [["#"], [w("loading", "Loading")], [w("container", "Container")], [w("truck_driver", "Truck and driver")], [w("date", "Date")], [w("quantity", "Quantity"), 1], [w("net_kg", "Net (kg)"), 1], [w("receiving", "Receiving")]],
      rows: b.loadings.map((l, i) => [String(i + 1), [l.no || "—"], l.container || "—", l.truck || "—", dash(l.date), [fig(l.quantity), unit], l.net ? fig(l.net) : "—", l.received]), empty: w("nothing_loaded", "Nothing is loaded yet"), foot: b.loadings.length ? ["", w("total", "Total"), "", "", "", fig(b.loadedQty), "", ""] : null } },
    { key: "payments", title: w("payments", "Payments"), extra: !b.payments.length, table: { cols: [["#"], [w("date", "Date")], [w("kind", "Kind")], [w("serial", "Serial")], ["DR"], ["CR"], [`${w("amount", "Amount")} (${b.currency})`, 1], ...(two ? [[`${w("final", "Final")} (${b.finalCurrency})`, 1] as const] : [])],
      rows: b.payments.map((p, i) => [String(i + 1), dash(p.date), kindWord(w, p.kind), dash(p.serial), dash(p.debit), dash(p.credit), [money(p.amount)], ...(two ? [p.final == null ? "—" : money(p.final)] : [])]), empty: w("no_payment", "No payment on this bill yet") } },
    { key: "post", title: done ? w("written_drcr", "Transferred: DR and CR") : w("will_write", "What will be written: DR and CR"), tag: mark, done: Boolean(done && !done.unsure), table: { cols: [[w("side", "Side")], [w("entry_no", "Entry no.")], [w("account", "Account")], [`DR (${b.finalCurrency})`, 1], [`CR (${b.finalCurrency})`, 1], [w("time", "Time")], [w("user", "User")]],
      rows: [[{ tag: "DR", c: "b" }, done ? dash(done.drNo) : wait, [b.debit.name || b.debit.code || "—", b.debit.name ? b.debit.code : ""], [money(b.debitFinal ?? b.totalFinal)], "", done ? dash(done.at) : "—", done ? dash(done.by) : "—"], [{ tag: "CR", c: "g" }, done ? dash(done.crNo) : wait, [b.credit.name || b.credit.code || "—", b.credit.name ? b.credit.code : ""], "", [money(b.creditFinal ?? b.totalFinal)], done ? dash(done.at) : "—", done ? dash(done.by) : "—"]],
      foot: ["", "", w("total", "Total"), money(b.debitFinal ?? b.totalFinal), money(b.creditFinal ?? b.totalFinal), "", ""] } },
  ];
  return { title: b.title, no: b.no, sub: b.date, status: mark.tag, ok: Boolean(done && !done.unsure), sections };
}
