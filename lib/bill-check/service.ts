import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { resolveBrandingServer } from "@/lib/branding/server";
import { sessionSqlScope, type SqlScope } from "@/lib/api/scope-middleware";
import { isLocalSalesFormData } from "@/lib/sales/local-sales-source";
import { listBoardRows } from "@/lib/transfer-board/board-service";
import { num, round2, str, type BoardKind, type BoardRow } from "@/lib/transfer-board/model";
import { laneSummaryOf, localLoadingEntriesOf, saleSummaryOf, type BillDetail } from "@/lib/stock/register-detail";
import { readBill, readLoads, type BillType, type readBillWithDetail } from "@/lib/stock/register-detail-read";
import {
  shareOut, sumQty, type Account, type BillCheck, type CheckEntry, type CheckGoods, type CheckLoad, type CheckPayment, type CheckSale, type CheckTransfer, type Party, type Qty,
} from "./model";

/** Journal Bill Checking — reads one bill the viewer may see, with its loadings, posted entry and payments. Read only, no copies, no postings. */

type Sql = ReturnType<typeof postgres>;
type Any = Record<string, any>;

const json = (v: unknown): Any => {
  if (v && typeof v === "object") return v as Any;
  if (typeof v === "string" && v.trim()) { try { const p = JSON.parse(v); return typeof p === "string" ? json(p) : (p ?? {}); } catch { return {}; } }
  return {};
};
const arr = (v: unknown): Any[] => { const x = Array.isArray(v) ? v : json(v); return Array.isArray(x) ? x.filter((r) => r && typeof r === "object") : []; };
const first = (...v: unknown[]) => { for (const x of v) { const s = str(x); if (s && s !== "-" && s !== "—") return s; } return ""; };
const day = (v: unknown) => (v instanceof Date ? v.toISOString() : str(v)).slice(0, 10);
const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(String(v).replace(/,/g, "")); return Number.isFinite(x) ? x : null; };
const rateText = (rate: unknown, op: unknown) => { const r = num(rate); return r > 0 && r !== 1 ? `${str(op) === "/" ? "÷" : "×"} ${r}` : ""; };

/** The ledger text of a posting repeats the whole bill (goods, quantity, weights, price); here only what the bill itself does not show. */
export function brief(text: string): string {
  const parts = text.split("|").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 4) return text;
  const own = parts.filter((x) => !/^(purchase bill|sales? bill|goods|qty|quantity|gross|net|purchase price|sales? price|price|date|system|manual bill|party|country|branch|payment currency|transfer currency|exchange rate|paid amount|amount)\b/i.test(x));
  return own.length ? own.join(" | ") : parts[0];
}

/* ---------------------------------------------------------------- goods */

/** A goods line as entered on a booking or sale form. */
function formGoods(g: Any, form: Any, billCurrency: string): CheckGoods {
  const currency = first(g.purchaseCurrency && !g.salesCurrency ? g.purchaseCurrency : g.salesCurrency, g.currencyType, billCurrency).toUpperCase();
  const finalCurrency = first(g.secondaryCurrency, String(form.secondaryCurrency || "").split(/[\s-]/)[0]).toUpperCase();
  const amount = n(g.totalAmount), final = n(g.finalAmount);
  return {
    name: first(g.goodsName, g.productName, form.goodsName), brand: first(g.brand), size: first(g.size, g.goodsSize), hs: first(g.hsCode), origin: first(g.origin),
    lot: first(g.lotNo, g.stockLotNo, g.lotRef, form.lotRef),
    q: { qty: n(g.qtyNo ?? g.quantity), unit: first(g.qtyName, g.unit, form.qtyName), gross: n(g.grossWeight), net: n(g.netWeight) },
    price: n(g.coursePrice ?? g.unitPrice), perUnit: /unit|qty|carton|bag/i.test(first(g.priceBasis, g.priceType)), currency, amount,
    final: final !== null && finalCurrency && (finalCurrency !== currency || final !== amount) ? { currency: finalCurrency, amount: final } : null,
    rate: rateText(g.exchangeRate ?? form.exchangeRate, g.op ?? form.operator), loaded: null, sold: null,
  };
}

function localGoods(bill: Any): CheckGoods[] {
  const currency = first(bill.purchase_currency, bill.local_currency).toUpperCase(), local = first(bill.local_currency).toUpperCase();
  const lines = arr(bill.line_items);
  const one = (g: Any | null): CheckGoods => {
    const amount = n(g ? g.totalAmount ?? g.purchaseCost : bill.purchase_cost), final = g ? n(g.finalAmount ?? g.finalCost) : n(bill.final_cost);
    return {
      name: first(g?.goodsName, bill.goods_name), brand: first(g ? g.brand : bill.brand), size: first(g ? g.size : bill.size), hs: first(g?.hsCode),
      origin: first(g?.origin, g?.originCountryName, bill.origin_country_name), lot: first(g?.lotNo, bill.lot_no),
      q: { qty: n(g ? g.numbers ?? g.quantityCount ?? g.qty : num(bill.numbers) > 0 ? bill.numbers : bill.quantity_kgs), unit: first(g?.quantityName, bill.quantity_name),
        gross: n(g ? g.totalGrossWeight : bill.total_gross_weight), net: n(g ? g.netWeight : bill.net_weight) },
      price: n(g ? g.purchaseRate ?? g.rate ?? bill.purchase_rate : bill.purchase_rate), perUnit: /unit|qty|pkg|carton|bag/i.test(first(g?.rateType, bill.rate_type)), currency, amount,
      final: final !== null && local && (local !== currency || final !== amount) ? { currency: local, amount: final } : null,
      rate: rateText(bill.exchange_rate, "*"), loaded: null, sold: null,
    };
  };
  return lines.length ? lines.map(one) : [one(null)];
}

/* ---------------------------------------------------------------- loadings */

function purchaseLoads(type: BillType, bill: Any, rows: Any[]): CheckLoad[] {
  const fixed = rows.map((r) => {
    const p = json(r.report_payload);
    // The wizard keeps the loaded quantity in its form when the column was left at 0.
    return { ...r, loaded_quantity: num(r.loaded_quantity) || (p.loadedQuantity ?? p.loadingQuantity ?? r.loaded_quantity) };
  });
  const embedded = type === "local" ? localLoadingEntriesOf(bill.loading_details, str(bill.goods_name), str(bill.quantity_name), str(bill.id)) : [];
  const seen = new Set(rows.map((r) => str(r.source_id)));
  const unit = type === "local" ? str(bill.quantity_name) : first(arr(json(bill.form_data).goodsEntries)[0]?.qtyName);
  const out = [
    ...fixed.map((r) => ({ s: laneSummaryOf(r), p: json((r as Any).report_payload), r: r as Any })),
    ...embedded.filter((e) => !seen.has(e.id)).map((s) => ({ s, p: {} as Any, r: {} as Any })),
  ].sort((a, b) => a.s.loadingDate.localeCompare(b.s.loadingDate) || a.s.loadingNo.localeCompare(b.s.loadingNo));
  return out.map(({ s, p, r }) => ({
    id: s.id, no: first(s.loadingNo), date: day(first(s.loadingDate)), goods: first(s.goodsName, bill.goods_name, arr(json(bill.form_data).goodsEntries)[0]?.goodsName),
    q: { qty: s.qty, unit: s.unit || unit, gross: s.gross, net: s.net }, bl: first(s.bl), vessel: first(r.vessel_name, p.vesselName), container: first(s.container), seal: first(s.seal),
    truck: first(s.truck), driver: first(s.driver), phone: first(s.driverPhone), mode: first(s.transportMode, p.transportMode),
    from: type === "local" ? first(bill.supplier_name, s.loadingPort) : first(p.loadingCountry, s.loadingPort), fromSub: type === "local" ? "" : p.loadingCountry ? first(s.loadingPort, p.loadingPort) : "",
    to: type === "local" ? first(s.warehouse, s.receivingPort) : first(p.receivedCountry, p.receivingCountry, s.receivingPort), toSub: type === "local" ? "" : p.receivedCountry || p.receivingCountry ? first(s.receivingPort, p.receivedPort) : "",
    received: day(first(s.receivedAt)), status: first(s.shipmentStatus, s.status),
  }));
}

async function salesLoads(sql: Sql, id: string): Promise<CheckLoad[]> {
  const rows = await sql`select r.* from public.sales_loading_records r where r.sales_order_id = ${id}::uuid order by r.loading_date nulls last, r.created_at`;
  return (rows as Any[]).map((r) => {
    const d = json(r.details), goods = arr(r.goods), dest = json(d.destination);
    const totals = sumQty(goods.map((g) => ({ qty: n(g.quantity), unit: str(g.unit), gross: n(g.gross), net: n(g.net) })));
    return {
      id: str(r.id), no: r.entry_no ? `#${r.entry_no}` : "", date: day(r.loading_date), goods: [...new Set(goods.map((g) => str(g.goods)).filter(Boolean))].join(", "),
      q: totals.length === 1 ? totals[0] : { qty: null, unit: "", gross: null, net: null }, bl: first(d.bl), vessel: first(d.vessel), container: first(r.container_number), seal: first(d.seal),
      truck: first(d.vehicle, d.truckName), driver: first(d.driver), phone: first(d.driverMobile), mode: first(d.transportMode),
      from: first(d.loadingCountry, d.loadingPort), fromSub: d.loadingCountry ? first(d.loadingPort) : "",
      to: first(d.receivedCountry, d.receivedPort, json(dest.warehouse).name), toSub: d.receivedCountry ? first(d.receivedPort) : "",
      received: day(r.received_date), status: r.received_date ? "received" : "loaded",
    };
  });
}

/* ---------------------------------------------------------------- entry and payments */

type Line = { entry: string; dr: boolean; serial: string; account: Account; details: string; amount: number; currency: string; date: string; entrySerial: string };

async function entryLines(sql: Sql, ids: string[]): Promise<Line[]> {
  if (!ids.length) return [];
  const rows = await sql`
    select l.roznamcha_entry_id, l.debit, l.credit, l.currency, l.description, l.super_admin_serial_number as line_serial,
      coalesce(lg.name, ea.name) as account_name, coalesce(lg.code, ea.code, l.account_number) as account_code, e.entry_date, e.super_admin_serial_number as entry_serial
    from public.roznamcha_lines l join public.roznamcha_entries e on e.id = l.roznamcha_entry_id and e.deleted_at is null
    left join public.ledgers lg on lg.id = l.ledger_id left join public.enterprise_accounts ea on ea.id = l.enterprise_account_id
    where l.roznamcha_entry_id = any(${ids}::uuid[])
    order by l.super_admin_serial_number nulls last, l.id`;
  return (rows as Any[]).map((r) => {
    const dr = num(r.debit) > 0;
    return { entry: str(r.roznamcha_entry_id), dr, serial: str(r.line_serial), account: { name: str(r.account_name), code: str(r.account_code) }, details: str(r.description),
      amount: round2(num(dr ? r.debit : r.credit)), currency: str(r.currency).toUpperCase(), date: day(r.entry_date), entrySerial: str(r.entry_serial) };
  }).filter((l) => l.amount > 0);
}
const side = (lines: Line[], entry: string, dr: boolean): Account | null => {
  const mine = lines.filter((l) => l.entry === entry && l.dr === dr);
  return mine.length ? { name: [...new Set(mine.map((l) => l.account.name))].join(" + "), code: [...new Set(mine.map((l) => l.account.code))].join(" + ") } : null;
};

async function paymentRows(sql: Sql, kind: BoardKind, id: string): Promise<Any[]> {
  if (kind === "sales_booking" || kind === "local_sales") return sql`
    select p.id, p.payment_kind as kind, p.payment_date as date, p.amount, p.currency_code, p.exchange_rate, p.base_currency_amount, p.remarks as narration, p.manual_reference_number as reference_no,
      p.super_admin_serial, p.roznamcha_entry_id, re.super_admin_serial_number as journal_no, pm.name as method, pr.full_name as user_name, null as dr_name, null as dr_code, null as cr_name, null as cr_code, null as applied
    from public.sales_order_payments p
    left join public.roznamcha_entries re on re.id = p.roznamcha_entry_id left join public.payment_methods pm on pm.id = re.payment_method_id
    left join public.profiles pr on pr.id = coalesce(p.created_by, re.created_by)
    where p.sales_order_id = ${id}::uuid and p.deleted_at is null and p.status = 'posted' and re.deleted_at is null
    order by p.payment_date, p.created_at`;
  return sql`
    select p.id, p.kind::text as kind, p.entry_date as date, p.amount, p.currency_code, p.exchange_rate, p.base_currency_amount, p.narration, p.reference_no,
      p.super_admin_serial, p.roznamcha_entry_id, re.super_admin_serial_number as journal_no, pm.name as method, pr.full_name as user_name,
      dl.name as dr_name, dl.code as dr_code, cl.name as cr_name, cl.code as cr_code, p.applied_purchase_amount as applied
    from public.purchase_order_payments p
    left join public.roznamcha_entries re on re.id = p.roznamcha_entry_id left join public.payment_methods pm on pm.id = re.payment_method_id
    left join public.profiles pr on pr.id = coalesce(p.created_by, re.created_by)
    left join public.ledgers dl on dl.id = p.debit_ledger_id left join public.ledgers cl on cl.id = p.credit_ledger_id
    where ${kind === "local_purchase" ? sql`p.local_purchase_id = ${id}::uuid` : sql`p.purchase_order_id = ${id}::uuid`} and p.deleted_at is null and p.status = 'posted'
    order by p.entry_date, p.created_at`;
}

/** The bill's own CR and DR as posted (each with its serial) and every payment made on it. */
async function money(sql: Sql, row: BoardRow, bill: Any) {
  const sales = row.kind === "sales_booking" || row.kind === "local_sales";
  const all = await paymentRows(sql, row.kind, row.id);
  const trace = json(json(bill.form_data).transferTrace), check = json(json(bill.form_data).transferVerification);
  const booking = all.find((p) => p.kind === "booking");
  const UUID = /^[0-9a-f-]{36}$/i;
  const entryId = [booking?.roznamcha_entry_id, bill.roznamcha_entry_id, trace.roznamchaEntryId, check.journalId].map(str).find((v) => UUID.test(v)) ?? "";
  const pays = all.filter((p) => p.kind !== "booking" && str(p.id) !== str(trace.paymentId) && (!entryId || str(p.roznamcha_entry_id) !== entryId));
  const lines = await entryLines(sql, [...new Set([entryId, ...pays.map((p) => str(p.roznamcha_entry_id))].filter((v) => UUID.test(v)))]);
  const own = lines.filter((l) => l.entry === entryId);
  const entries: CheckEntry[] = own.length
    ? [...own.filter((l) => !l.dr), ...own.filter((l) => l.dr)].map((l) => ({ type: l.dr ? "DR" : "CR", serial: l.serial, account: l.account, details: brief(l.details), amount: l.amount, currency: l.currency, date: l.date }))
    // Not posted yet: the accounts chosen on the bill, without a serial.
    : ([["CR", row.salesAccount], ["DR", row.purchaseAccount]] as const).map(([type, account]) => ({ type, serial: "", account, details: row.bookingNo, amount: row.bill.total, currency: row.bill.currency, date: row.date }));
  const payments: CheckPayment[] = pays.map((p) => {
    const e = str(p.roznamcha_entry_id), currency = str(p.currency_code).toUpperCase(), amount = round2(num(p.amount));
    const same = currency === row.bill.currency;
    const applied = p.applied != null ? num(p.applied) : same ? amount : sales && p.base_currency_amount != null ? num(p.base_currency_amount) : null;
    return {
      id: str(p.id), serial: str(p.super_admin_serial), date: day(p.date), user: str(p.user_name), kind: str(p.kind), method: str(p.method), details: brief(first(p.narration, lines.find((l) => l.entry === e)?.details, p.reference_no)),
      dr: side(lines, e, true) ?? { name: str(p.dr_name), code: str(p.dr_code) }, cr: side(lines, e, false) ?? { name: str(p.cr_name), code: str(p.cr_code) },
      roznamcha: str(p.journal_no), amount, currency, rate: n(p.exchange_rate), applied: applied === null ? null : round2(applied),
    };
  });
  return { entries, payments, own, entrySerial: own[0]?.entrySerial ?? "" };
}

/* ---------------------------------------------------------------- accounts */

async function parties(sql: Sql, row: BoardRow, form: Any, posted: { dr?: Account; cr?: Account }): Promise<{ dr: Party; cr: Party; company: string }> {
  // The posted entry names the account by its ledger code; a bill not posted yet by the number chosen on its form.
  const drAccount = posted.dr?.code ? posted.dr : row.purchaseAccount, crAccount = posted.cr?.code ? posted.cr : row.salesAccount;
  const codes = [drAccount.code, crAccount.code].filter(Boolean);
  const rows = codes.length ? await sql`
    select a.id::text, a.code, a.account_number, a.name, a.currency, a.contacts, a.full_address, a.account_address, c.address as company_address, k.name as country,
      coalesce(c.legal_name, c.name) as company, c.tax_number, c.registration_number, c.owner_name, c.contacts as company_contacts
    from public.enterprise_accounts a left join public.companies c on c.id = a.company_id and c.deleted_at is null left join public.countries k on k.id = a.country_id
    where a.deleted_at is null and (a.code = any(${codes}::text[]) or a.account_number = any(${codes}::text[]) or a.id::text = any(${codes}::text[]))` as Any[] : [];
  const contact = (v: unknown) => [...new Set(arr(v).map((c) => first(c.value, c.phone, c.email)).filter(Boolean))].join(", ");
  // An address is free text on older accounts and a set of fields on newer ones.
  const address = (v: unknown) => { const o = json(v); return Object.keys(o).length ? first(o.full, o.fullAddress, o.address, Object.values(o).filter((x) => typeof x === "string" && x && !/^[0-9a-f-]{36}$/i.test(x)).join(", ")) : typeof v === "string" ? v : ""; };
  const party = (a: Account, co: Any): Party => {
    const r = rows.find((x) => x.code === a.code) ?? rows.find((x) => x.account_number === a.code || x.id === a.code) ?? {};
    return {
      name: first(r.name, a.name), code: first(r.code, a.code), company: first(r.company, co.name), country: first(r.country, co.country), currency: first(r.currency).toUpperCase(),
      taxNo: first(r.tax_number, r.registration_number, co.tax), person: first(r.owner_name), contact: first(contact(r.contacts), contact(r.company_contacts), co.phone), address: first(address(r.full_address), address(r.account_address), address(r.company_address), co.address),
    };
  };
  const sales = row.kind === "sales_booking" || row.kind === "local_sales";
  const seller = { name: form.salesCompanyName, country: form.salesCountry, tax: form.salesGstTrn, phone: form.salesAccountMobile, address: form.salesCompanyAddress };
  const customer = { name: form.customerCompanyName, country: form.customerCountry, tax: form.customerGstTrn, phone: form.customerAccountMobile, address: form.customerCompanyAddress };
  const dr = party(drAccount, sales ? customer : { name: form.purchaseCompanyName }), cr = party(crAccount, sales ? seller : {});
  const [own] = await sql`select coalesce(nullif(b.branding_company_name, ''), c.legal_name, c.name) as name from public.city_branches b left join public.companies c on c.id = b.company_id and c.deleted_at is null
    where b.id::text = ${row.branchId} limit 1` as Any[];
  // our own side carries the branch's company when its account names none (the payment page already shows it)
  const ours = sales ? cr : dr, company = first(own?.name, ours.company);
  ours.company = ours.company || company;
  return { dr, cr, company };
}

/* ---------------------------------------------------------------- the bill */

async function build(sql: Sql, row: BoardRow, bill: Any, loads: CheckLoad[]): Promise<BillCheck> {
  const data = json(bill.form_data), form = json(data.form), entries = arr(data.goodsEntries);
  const sales = row.kind === "sales_booking" || row.kind === "local_sales";
  const goods = row.kind === "local_purchase" ? localGoods(bill) : (entries.length ? entries : [form]).map((g) => formGoods(g, form, row.bill.currency));
  shareOut(goods.map((g) => ({ name: g.name, unit: g.q.unit })), loads.map((l) => ({ name: l.goods, q: l.q }))).forEach((q, i) => { goods[i].loaded = q; });
  const m = await money(sql, row, bill);
  const cr = m.own.find((l) => !l.dr), dr = m.own.find((l) => l.dr);
  const p = await parties(sql, row, form, { dr: dr?.account, cr: cr?.account });
  const date = m.own[0]?.date ?? "";
  const transfers: CheckTransfer[] = [
    { key: "purchase", done: Boolean(dr), no: dr?.serial ?? "", date: dr?.date ?? "" }, { key: "sales", done: Boolean(cr), no: cr?.serial ?? "", date: cr?.date ?? "" },
    { key: "roznamcha", done: Boolean(m.own.length), no: m.entrySerial, date },
    // The P/S Journal lists a bill from the moment its entry is posted; it has no number of its own there.
    { key: "journal", done: Boolean(m.own.length), no: "", date },
  ];
  if (!sales) {
    const w = await sql`select t.transfer_no, t.transfer_date from public.journal_stock_transfers t
      where t.deleted_at is null and t.confirmed_at is not null and t.reversed_at is null and ${row.kind === "local_purchase" ? sql`t.local_purchase_id = ${row.id}::uuid` : sql`t.purchase_order_id = ${row.id}::uuid`}
      order by t.confirmed_at limit 1` as Any[];
    transfers.push({ key: "warehouse", done: w.length > 0 || row.goods.entered > 0, no: str(w[0]?.transfer_no), date: day(w[0]?.transfer_date) });
  }
  const notify = [form.notifyPartyName ?? form.notifyParty, form.notifyPartyAddress, form.notifyPartyPhone, form.notifyPartyEmail].map(str).filter((v) => v && !/^(no|yes|true|false)$/i.test(v)).join("\n");
  const look = await sql`select b.country_id::text, b.country_branch_id::text from public.city_branches b where b.id::text = ${row.branchId} limit 1`.then(([x]) => resolveBrandingServer({ countryId: (x as Any)?.country_id || row.countryId || null, countryBranchId: (x as Any)?.country_branch_id ?? null, cityBranchId: x ? row.branchId : null })).catch(() => null);
  const brand = look ? { logo: str(look.logoUrl), address: str(look.address), phone: str(look.phone), email: str(look.email) } : undefined;
  return { row, notify, brand, company: p.company, dr: p.dr, cr: p.cr, goods, loads, entries: m.entries, payments: m.payments, transfers, sales: null, soldTotal: null };
}

/** One bill of a transfer page. Null when it does not exist or is outside the viewer's scope. */
export async function readBillCheck(sql: Sql, session: ErpSession, kind: BoardKind, id: string): Promise<BillCheck | null> {
  const [row] = await listBoardRows(sql, session, kind, id);
  if (!row) return null;
  if (kind === "sales_booking" || kind === "local_sales") {
    const [so] = await sql`select so.* from public.sales_orders so where so.id = ${id}::uuid and so.deleted_at is null` as Any[];
    return so ? build(sql, row, so, await salesLoads(sql, id)) : null;
  }
  const type: BillType = kind === "local_purchase" ? "local" : "booking";
  const bill = await readBill(sql, sessionSqlScope({ ...session }), type, id);
  if (!bill) return null;
  // The bill is authorized above; its own loadings come with it, as on the transfer pages.
  const all: SqlScope = { kind: "all" };
  return build(sql, row, bill, purchaseLoads(type, bill, await readLoads(sql, all, type, id)));
}

/** The Warehouse Register bill: the purchase with its loadings and, when the viewer may see sales, what was sold from it. */
export async function billCheckOfPurchase(sql: Sql, session: ErpSession, type: BillType, read: NonNullable<Awaited<ReturnType<typeof readBillWithDetail>>>): Promise<BillCheck | null> {
  const id = str(read.bill.id);
  const check = await readBillCheck(sql, session, type === "local" ? "local_purchase" : "purchase_booking", id);
  if (!check) return null;
  const detail: BillDetail = read.detail;
  const sales: CheckSale[] = detail.sales.map((s) => {
    const raw = (read.sales as Any[]).find((r) => str(r.id) === s.id) ?? {};
    const data = json(raw.form_data), form = json(data.form), lines = arr(data.goodsEntries);
    const mine = lines.filter((l) => !s.goodsName || s.goodsName.includes(first(l.goodsName, l.productName)));
    const g = formGoods(mine[0] ?? lines[0] ?? form, form, str(raw.currency_code));
    const local = isLocalSalesFormData(data);
    return {
      id: s.id, no: first(s.saleNo), date: day(first(s.date)), customer: { name: first(form.customerAccountName, s.customer), code: first(form.customerAccountNo) },
      goods: first(s.goodsName), brand: g.brand, size: g.size, lot: g.lot, q: { qty: s.qty, unit: s.unit, gross: s.gross ?? null, net: s.net },
      price: g.price, currency: g.currency, amount: mine.length === 1 ? g.amount : s.amount, final: mine.length === 1 ? g.final : null, rate: g.rate,
      paid: n(raw.paid_amount), payment: first(s.paymentStatus), posted: /posted|transferred/i.test(str(raw.ledger_posting_status)),
      href: local ? `/dashboard/sales/sales-order?transfer=1&source=local&check=${s.id}` : `/dashboard/sales/sales-order?transfer=1&check=${s.id}`,
    };
  });
  shareOut(check.goods.map((g) => ({ name: g.name, unit: g.q.unit })), sales.map((s) => ({ name: s.goods, q: s.q }))).forEach((q, i) => { check.goods[i].sold = q; });
  const linked = sumQty(sales.map((s) => s.q));
  // Stock kept by lot knows what left it, also when the sale entry itself holds no lot number.
  const lots: Qty[] = detail.quantityGroups.filter((g) => g.sold !== null).map((g) => ({ qty: g.sold, unit: g.unit, gross: null, net: null }));
  const soldTotal = linked.some((q) => (q.qty ?? 0) > 0) || !lots.some((q) => (q.qty ?? 0) > 0) ? linked : lots;
  return { ...check, sales, soldTotal };
}
