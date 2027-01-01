import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { sqlLocalSalesSource } from "@/lib/sales/local-sales-source";
import { salesPaymentTransferReport } from "@/lib/sales/payment-transfer-report";
import { goodsPosition, localPurchasePaid, num, round2, str, type BoardKind, type BoardPayment, type BoardRow } from "./model";

/**
 * Transfer Payment board rows — read only, from the original bills (no copies, no postings).
 * Every query is limited to the viewer's scope (Super Admin all, Country Admin own country, Branch Admin own branch).
 */

type Sql = ReturnType<typeof postgres>;
type Any = Record<string, any>;

const json = (v: unknown): Any => {
  if (v && typeof v === "object") return v as Any;
  if (typeof v === "string" && v.trim()) { try { const p = JSON.parse(v); return typeof p === "string" ? json(p) : (p ?? {}); } catch { return {}; } }
  return {};
};
const arr = (v: unknown): Any[] => (Array.isArray(v) ? v : Array.isArray(json(v)) ? (json(v) as any) : []);
const day = (v: unknown) => (v instanceof Date ? v.toISOString() : str(v)).slice(0, 10);
const first = (...v: unknown[]) => { for (const x of v) { const s = str(x); if (s && s !== "-") return s; } return ""; };

function payment(p: Any, kindKey = "kind", dateKey = "entry_date"): BoardPayment {
  return { date: day(p[dateKey] ?? p.created_at), kind: str(p[kindKey]), amount: round2(num(p.amount)), currency: str(p.currency_code).toUpperCase(), ref: first(p.reference_no, p.manual_reference_number, p.super_admin_serial) };
}

async function purchaseBookings(sql: Sql, session: ErpSession, id?: string, all = false): Promise<BoardRow[]> {
  const scope = sessionSqlScope(session);
  const rows = await sql`
    select po.*, c.name as country_name, cb.name as country_branch_name, ci.name as city_branch_name, ci.code as city_branch_code, cb.code as country_branch_code, pr.full_name as user_name,
      coalesce((select jsonb_agg(jsonb_build_object('loaded', plr.loaded_quantity, 'received', plr.received_quantity, 'mode', plr.transport_mode,
          'company', coalesce(plr.transport_company, plr.carrier_name), 'vehicle', plr.vehicle_no, 'container', plr.container_number,
          'driver', plr.driver_name, 'mobile', plr.driver_mobile, 'eta', plr.expected_arrival_date, 'expense', plr.transport_expense_amount,
          'expenseCurrency', plr.transport_expense_currency, 'payload', plr.report_payload) order by plr.created_at)
        from public.purchase_loading_records plr where plr.purchase_order_id = po.id and plr.deleted_at is null), '[]'::jsonb) as loadings,
      coalesce((select sum(j.quantity) filter (where j.confirmed_at is not null and j.reversed_at is null) from public.journal_stock_transfers j where j.purchase_order_id = po.id and j.deleted_at is null), 0) as jst_entered,
      coalesce((select sum(j.quantity) filter (where j.issued_at is not null and j.reversed_at is null) from public.journal_stock_transfers j where j.purchase_order_id = po.id and j.deleted_at is null), 0) as jst_out,
      coalesce((select jsonb_agg(to_jsonb(p) order by p.entry_date, p.created_at) from public.purchase_order_payments p
        where p.purchase_order_id = po.id and p.deleted_at is null and p.status = 'posted' and p.kind <> 'booking'), '[]'::jsonb) as payments
    from public.purchase_orders po
    left join public.countries c on c.id = po.country_id
    left join public.country_branches cb on cb.id = po.country_branch_id
    left join public.city_branches ci on ci.id = po.city_branch_id
    left join public.profiles pr on pr.id = po.created_by
    where po.deleted_at is null and ${id ? sql`po.id = ${id}::uuid` : all ? sql`lower(coalesce(to_jsonb(po)->>'status', '')) not in ('cancelled', 'canceled', 'void', 'rejected')` : sql`po.ledger_posting_status in ('posted', 'transferred')`} and (${sqlScopeCondition(sql, scope, "po")})
    order by po.created_at desc limit 1000`;
  return (rows as Any[]).map((po) => {
    const data = json(po.form_data);
    const form = json(data.form);
    const wf = json(data.workflow);
    const totals = json(data.totals);
    const goods = arr(data.goodsEntries);
    const g0 = goods[0] ?? {};
    const loadings = arr(po.loadings);
    const currency = first(g0.purchaseCurrency, form.purchaseCurrency, form.currencyType, po.purchase_currency, po.currency_code).toUpperCase();
    const total = num(totals.grandPrimaryFinal) || num(po.total_goods_original) || num(po.order_total);
    const advance = num(po.advance_paid);
    const paid = advance + num(po.remaining_paid);
    // Transport: the loading records carry the transporter and its charges / payments
    const tPayments: BoardPayment[] = [];
    let payable = 0, tPaid = 0, tCurrency = "";
    for (const l of loadings) {
      const pl = json(l.payload);
      payable += num(pl.transportCharges ?? pl.freightAmount ?? l.expense);
      tCurrency ||= first(pl.transportCurrency, l.expenseCurrency);
      const ps = arr(pl.transportPayments);
      tPaid += ps.reduce((s, p) => s + num(p.settledAmount ?? p.amount), 0) || num(pl.transportPaid);
      for (const p of ps) tPayments.push({ date: day(p.date ?? p.paymentDate ?? p.createdAt), kind: "transport", amount: round2(num(p.settledAmount ?? p.amount)), currency: str(p.currency || tCurrency).toUpperCase(), ref: first(p.reference, p.referenceNo, p.voucherNo) });
    }
    const last = loadings[loadings.length - 1] ?? {};
    const lp = json(last.payload);
    const mode = first(last.mode, lp.transportMode, form.shippingMode);
    const loaded = loadings.reduce((s, l) => s + num(l.loaded), 0);
    const received = loadings.reduce((s, l) => s + num(l.received), 0) + num(po.jst_entered);
    const billQty = num(totals.totalQty ?? totals.totalQuantity) || goods.reduce((s, g) => s + num(g.qtyNo), 0);
    const no = first(po.purchase_order_no, wf.systemBillNumber);
    return {
      id: String(po.id), posted: ["posted", "transferred"].includes(str(po.ledger_posting_status).toLowerCase()), kind: "purchase_booking", bookingNo: no, billNo: first(wf.manualBillNumber, form.billNo, no),
      superSerial: first(po.super_admin_serial_number, wf.superAdminSerialNo), countrySerial: first(po.country_transaction_serial_number, wf.countrySerialNo),
      branchSerial: first(po.branch_transaction_serial_number, wf.branchSerialNo), date: day(form.purchaseDate || po.created_at),
      countryId: str(po.country_id), countryName: first(po.country_name, form.branchCountry), branchId: str(po.city_branch_id || po.country_branch_id),
      branchName: first(po.city_branch_name, po.country_branch_name, form.branchName), userId: first(po.created_by, form.userId, json(json(wf.posting).postedBy).id),
      userName: first(po.user_name, form.userName, json(json(wf.posting).postedBy).name),
      purchaseAccount: { name: first(form.purchaseAccountName), code: first(form.purchaseAccountNo) },
      salesAccount: { name: first(form.salesAccountName), code: first(form.salesAccountNo) },
      goodsName: first(g0.goodsName, form.goodsName), goodsLines: goods.length, unit: first(g0.qtyName, form.qtyName), qty: round2(billQty),
      brand: first(g0.brand), size: first(g0.size, g0.goodsSize), branchCode: first(po.city_branch_code, po.country_branch_code), mainBranchName: first(po.country_branch_name),
      userCode: first(form.userCode),
      route: first(form.loadingCountry, form.loadingPort, form.receivedCountry, form.receivingCountry, form.receivedPort) ? {
        fromCountry: first(form.loadingCountry), fromPort: first(form.loadingPort, form.loadingBorder), fromDate: day(form.loadingDate),
        toCountry: first(form.receivedCountry, form.receivingCountry), toPort: first(form.receivedPortName, form.receivedPort, form.receivingPort), toDate: day(form.receivedDate),
      } : null,
      final: num(totals.grandFinal) > 0 ? { currency: first(String(form.secondaryCurrency || "").split(/[\s-]/)[0], form.finalCurrency).toUpperCase(), total: round2(num(totals.grandFinal)), rate: num(form.exchangeRate) } : null,
      grossKg: round2(num(totals.totalGross)), netKg: round2(num(totals.totalNet)),
      transport: loadings.length || mode ? {
        mode, company: first(last.company, lp.transportCompany, form.transportAgent), container: first(last.container, last.vehicle, lp.vehicleNo, form.containerNumbers),
        driver: first(last.driver, lp.driverName), mobile: first(last.mobile, lp.driverMobile), currency: (tCurrency || currency).toUpperCase(),
        payable: round2(payable), paid: round2(tPaid), remaining: round2(Math.max(0, payable - tPaid)), due: day(last.eta), payments: tPayments,
      } : null,
      bill: { currency, total: round2(total), advance: round2(advance), paid: round2(paid), remaining: round2(Math.max(0, total - paid)) },
      goods: goodsPosition({ billQty, entered: received, goneOut: num(po.jst_out), loaded, mode, eta: first(last.eta, form.receivedDate) }),
      payments: [...arr(po.payments).map((p) => payment(p)), ...tPayments],
      editHref: `/dashboard/purchase/new-purchase-booking-order?id=${encodeURIComponent(String(po.id))}&purchaseOrderNo=${encodeURIComponent(no)}`,
    };
  });
}

async function localPurchases(sql: Sql, session: ErpSession, id?: string, all = false): Promise<BoardRow[]> {
  const scope = sessionSqlScope(session);
  const rows = await sql`
    select lp.*, c.name as country_name, cb.name as country_branch_name, ci.name as city_branch_name, pr.full_name as user_name,
      dr.name as dr_name, dr.code as dr_code, cr.name as cr_name, cr.code as cr_code,
      coalesce((select sum(l.qty_purchased) from public.purchase_lots l where l.local_purchase_id = lp.id), 0) as lot_entered,
      (select sum(s.qty) filter (where s.state = 'available') from public.purchase_lots l join public.lot_stock s on s.lot_id = l.id where l.local_purchase_id = lp.id) as lot_available,
      coalesce((select sum(s.qty) filter (where s.state in ('available','reserved','loading','in_transit')) from public.purchase_lots l join public.lot_stock s on s.lot_id = l.id where l.local_purchase_id = lp.id), 0) as lot_held,
      coalesce((select jsonb_agg(to_jsonb(p) order by p.entry_date, p.created_at) from public.purchase_order_payments p
        where p.local_purchase_id = lp.id and p.deleted_at is null and p.status = 'posted' and p.kind <> 'booking'), '[]'::jsonb) as payments
    from public.local_purchases lp
    left join public.countries c on c.id = lp.country_id
    left join public.country_branches cb on cb.id = lp.country_branch_id
    left join public.city_branches ci on ci.id = lp.city_branch_id
    left join public.profiles pr on pr.id = lp.created_by
    left join lateral (select ea.name, ea.code from public.enterprise_accounts ea where ea.deleted_at is null and (ea.id::text = lp.purchase_account_no or ea.code = lp.purchase_account_no) limit 1) dr on true
    left join lateral (select ea.name, ea.code from public.enterprise_accounts ea where ea.deleted_at is null and (ea.id::text = coalesce(lp.sales_account_no, lp.broker_account_no) or ea.code = coalesce(lp.sales_account_no, lp.broker_account_no)) limit 1) cr on true
    where lp.deleted_at is null and ${id ? sql`lp.id = ${id}::uuid` : all ? sql`lower(coalesce(lp.status, '')) not in ('cancelled', 'canceled', 'void', 'rejected')` : sql`lower(coalesce(lp.status, '')) in ('posted', 'transferred', 'paid')`} and (${sqlScopeCondition(sql, scope, "lp")})
    order by lp.created_at desc limit 1000`;
  return (rows as Any[]).map((r) => {
    const payments = arr(r.payments);
    const finalCost = num(r.final_cost ?? r.purchase_cost);
    const postedPaid = payments.reduce((s, p) => s + num(p.amount), 0);
    const paid = localPurchasePaid({ finalCost, postedPaid, postedCount: payments.length, paymentMode: str(r.payment_mode), status: str(r.status), advanceAmount: num(r.advance_amount), roznamchaEntryId: r.roznamcha_entry_id });
    const advance = Math.min(paid, payments.filter((p) => str(p.kind) === "advance").reduce((s, p) => s + num(p.amount), 0) || (str(r.payment_mode).toLowerCase().includes("advance") ? paid : 0));
    const entries = arr(json(r.loading_details).entries);
    const lastLoad = entries[entries.length - 1] ?? {};
    const charges = arr(r.extra_charges).filter((x) => /transport|freight|truck|carriage/i.test(first(x.type, x.name, x.label)));
    const payable = charges.reduce((s, x) => s + num(x.amount), 0);
    const currency = first(r.local_currency, r.purchase_currency).toUpperCase();
    const entered = num(r.lot_entered);
    const goneOut = Math.max(0, entered - num(r.lot_held));
    const billQty = num(r.numbers);
    const no = first(r.super_admin_serial, r.journal_serial_no, r.entry_serial);
    return {
      id: String(r.id), posted: ["posted", "transferred", "paid"].includes(str(r.status).toLowerCase()), kind: "local_purchase", bookingNo: no, billNo: first(r.manual_bill_no, r.contract_no, no),
      superSerial: first(r.super_admin_serial), countrySerial: first(r.country_serial, r.country_serial_no), branchSerial: first(r.branch_serial, r.branch_serial_no),
      date: day(r.transfer_date || r.created_at), countryId: str(r.country_id), countryName: first(r.country_name),
      branchId: str(r.city_branch_id || r.country_branch_id), branchName: first(r.city_branch_name, r.country_branch_name),
      userId: str(r.created_by), userName: first(r.user_name),
      purchaseAccount: { name: first(r.dr_name), code: first(r.dr_code, r.purchase_account_no) },
      salesAccount: { name: first(r.cr_name, r.supplier_name), code: first(r.cr_code, r.sales_account_no, r.broker_account_no) },
      goodsName: first(r.goods_name), unit: first(r.quantity_name), qty: round2(billQty), grossKg: round2(num(r.total_gross_weight)), netKg: round2(num(r.net_weight)),
      transport: {
        mode: first(lastLoad.route, r.shipping_mode), company: first(lastLoad.transportCompany, lastLoad.transporter), container: first(lastLoad.truckNo, r.truck_no),
        driver: first(lastLoad.driverName, r.driver_name), mobile: first(lastLoad.driverPhone, r.driver_phone), currency,
        payable: round2(payable), paid: 0, remaining: round2(payable), due: day(r.loading_date), payments: [],
      },
      bill: { currency, total: round2(finalCost), advance: round2(advance), paid: round2(paid), remaining: round2(Math.max(0, finalCost - paid)) },
      goods: goodsPosition({ billQty, entered, goneOut, inStore: r.lot_available == null ? null : num(r.lot_available), loaded: entries.length ? billQty : 0, mode: "road", eta: day(r.loading_date) }),
      payments: payments.map((p) => payment(p)),
      editHref: `/dashboard/purchase/local-purchase?edit=${encodeURIComponent(String(r.id))}`,
    };
  });
}

async function salesOrders(sql: Sql, session: ErpSession, local: boolean, id?: string, all = false): Promise<BoardRow[]> {
  const scope = sessionSqlScope(session);
  const rows = await sql`
    select so.*, c.name as country_name, cb.name as country_branch_name, ci.name as city_branch_name, ci.code as city_branch_code, cb.code as country_branch_code, pr.full_name as user_name,
      coalesce((select jsonb_agg(jsonb_build_object('goods', r.goods, 'details', r.details, 'container', r.container_number, 'loading', r.loading_date, 'received', r.received_date) order by r.created_at)
        from public.sales_loading_records r where r.sales_order_id = so.id), '[]'::jsonb) as loadings,
      coalesce((select sum(j.quantity) filter (where j.issued_at is not null and j.reversed_at is null) from public.journal_stock_transfers j where j.sales_order_id = so.id and j.deleted_at is null), 0) as jst_out,
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'payment_kind', p.payment_kind, 'payment_date', p.payment_date, 'amount', p.amount, 'currency_code', p.currency_code,
          'base_currency_amount', p.base_currency_amount, 'status', p.status, 'roznamcha_entry_id', p.roznamcha_entry_id, 'manual_reference_number', p.manual_reference_number,
          'super_admin_serial', p.super_admin_serial, 'created_at', p.created_at, 'journal_status', re.status, 'journal_deleted_at', re.deleted_at,
          'operational_domain', coalesce(re.operational_domain, 'business')) order by p.payment_date, p.created_at)
        from public.sales_order_payments p left join public.roznamcha_entries re on re.id = p.roznamcha_entry_id
        where p.sales_order_id = so.id and p.deleted_at is null and p.status = 'posted'), '[]'::jsonb) as payments
    from public.sales_orders so
    left join public.countries c on c.id = so.country_id
    left join public.country_branches cb on cb.id = so.country_branch_id
    left join public.city_branches ci on ci.id = so.city_branch_id
    left join public.profiles pr on pr.id = so.created_by
    where so.deleted_at is null and ${id ? sql`so.id = ${id}::uuid` : all ? sql`lower(coalesce(so.sales_status::text, '')) not in ('cancelled', 'canceled', 'void', 'rejected')` : sql`so.ledger_posting_status in ('posted', 'transferred')`}
      and (${local ? sqlLocalSalesSource(sql as any, sql`so.form_data`) : sql`not (${sqlLocalSalesSource(sql as any, sql`so.form_data`)})`})
      and (${sqlScopeCondition(sql, scope, "so")})
    order by so.created_at desc limit 1000`;
  return (rows as Any[]).map((so) => {
    const pays = arr(so.payments);
    const order = { ...so, form_data: json(so.form_data) };
    const st = salesPaymentTransferReport(order, pays);
    const form = st.form as Any;
    const data = st.data as Any;
    const goods = arr(data.goodsEntries);
    const g0 = goods[0] ?? {};
    const loadings = arr(so.loadings);
    const last = loadings[loadings.length - 1] ?? {};
    const d = json(last.details);
    const loaded = loadings.reduce((s, l) => s + arr(l.goods).reduce((t, g) => t + num(g.quantity), 0), 0);
    const billQty = num(so.quantity) || goods.reduce((s, g) => s + num(g.qtyNo ?? g.quantity), 0);
    const currency = str(st.finalCurrency || so.currency_code).toUpperCase();
    const total = num(st.finalAmount ?? so.order_total);
    const received = st.received ?? num(so.paid_amount);
    const delivered = /deliver/i.test(str(so.delivery_status)) && !/pending|partial/i.test(str(so.delivery_status));
    const goneOut = Math.max(num(so.jst_out), loaded);
    const freight = num(d.transportCharges ?? d.freightAmount ?? form.freightCharges);
    const no = first(so.sales_order_no);
    const kind: BoardKind = local ? "local_sales" : "sales_booking";
    return {
      id: String(so.id), posted: ["posted", "transferred"].includes(str(so.ledger_posting_status).toLowerCase()), kind, bookingNo: no, billNo: first(so.manual_reference_number, form.billNo, no),
      superSerial: first(so.super_admin_serial_number, so.super_admin_serial), countrySerial: first(so.country_transaction_serial_number, so.country_serial_number),
      branchSerial: first(so.branch_transaction_serial_number, so.branch_serial_number), date: day(so.order_date || so.created_at),
      countryId: str(so.country_id), countryName: first(so.country_name, form.branchCountry), branchId: str(so.city_branch_id || so.country_branch_id),
      branchName: first(so.city_branch_name, so.country_branch_name, form.branchName), userId: str(so.created_by), userName: first(so.user_name, form.userName),
      purchaseAccount: { name: first(form.customerAccountName, so.customer_name), code: first(form.customerAccountNo, so.account_number, so.customer_number) },
      salesAccount: { name: first(form.salesAccountName), code: first(form.salesAccountNo) },
      goodsName: first(g0.goodsName, g0.productName, form.goodsName, so.product_summary), unit: first(g0.qtyName, g0.unit, form.qtyName, form.unit),
      brand: first(g0.brand, form.brand), size: first(g0.size, g0.goodsSize, form.size), branchCode: first(so.city_branch_code, so.country_branch_code), mainBranchName: first(so.country_branch_name),
      userCode: first(form.userCode), final: null, goodsLines: goods.length, lot: first(g0.lotNo, g0.stockLotNo, form.lotRef, form.stockLotNo),
      original: st.originalAmount != null && st.originalCurrency ? { currency: str(st.originalCurrency).toUpperCase(), total: round2(st.originalAmount), rate: num(st.rate), op: st.operator } : null,
      payType: first(st.condition, st.method),
      route: first(form.loadingCountry, form.loadingPort, form.loadingBorder, form.receivedCountry, form.receivingCountry, form.receivedPort) ? {
        fromCountry: first(form.loadingCountry), fromPort: first(form.loadingPort, form.loadingBorder, form.loadingLocation), fromDate: day(form.loadingDate),
        toCountry: first(form.receivedCountry, form.receivingCountry), toPort: first(form.receivedPortName, form.receivedPort, form.receivingPort, form.receivedBorder, form.receivingBorder), toDate: day(form.receivedDate),
      } : null,
      qty: round2(billQty), grossKg: round2(goods.reduce((s, g) => s + num(g.grossWeight ?? g.totalGross), 0)), netKg: round2(num(so.total_weight) || goods.reduce((s, g) => s + num(g.netWeight ?? g.totalNet), 0)),
      transport: loadings.length || freight || form.transportMode || form.shippingMode ? {
        mode: first(d.transportMode, form.transportMode, form.shippingMode), company: first(d.shippingLine, d.transportCompany, form.transportCompany),
        container: first(last.container, d.vehicleNo), driver: first(d.driverName), mobile: first(d.driverMobile), currency: first(d.transportCurrency, currency).toUpperCase(),
        payable: round2(freight), paid: 0, remaining: round2(freight), due: day(d.expectedArrival || last.received), payments: [],
      } : null,
      bill: { currency, total: round2(total), advance: round2(num(st.advance)), paid: round2(num(received)), remaining: round2(Math.max(0, total - num(received))) },
      goods: goodsPosition({ billQty, entered: billQty, goneOut, loaded, mode: first(d.transportMode, form.transportMode), eta: first(d.expectedArrival, last.received), delivered }),
      payments: pays.map((p) => payment(p, "payment_kind", "payment_date")),
      editHref: local
        ? `/dashboard/sales/local-sales?salesOrderId=${encodeURIComponent(String(so.id))}&returnTo=${encodeURIComponent("/dashboard/sales/local-sales")}`
        : `/dashboard/sales/new-sales-booking-order?salesOrderId=${encodeURIComponent(String(so.id))}`,
    };
  });
}

/** The transferred bills of one kind; `all` adds the ones not transferred yet (cancelled bills never); with `id`, that one bill whatever its status. */
export async function listBoardRows(sql: Sql, session: ErpSession, kind: BoardKind, id?: string, all = false): Promise<BoardRow[]> {
  if (kind === "purchase_booking") return purchaseBookings(sql, session, id, all);
  if (kind === "local_purchase") return localPurchases(sql, session, id, all);
  return salesOrders(sql, session, kind === "local_sales", id, all);
}

/** Panel 1 facts about the signed-in user and their scope. */
export async function viewerFacts(sql: Sql, session: ErpSession) {
  const scope = sessionSqlScope(session);
  const [me] = await sql`select p.full_name, au.last_sign_in_at from public.profiles p left join auth.users au on au.id = p.id where p.id = ${session.userId}::uuid`;
  const [counts] = await sql`
    select count(distinct ura.user_id) filter (where ura.is_active) as users_active,
           count(distinct ura.country_id) as countries,
           count(distinct coalesce(ura.city_branch_id, ura.country_branch_id)) as branches
    from public.user_role_assignments ura
    where ura.deleted_at is null and (${sqlScopeCondition(sql, scope, "ura")})`;
  return {
    name: first(me?.full_name, session.fullName, session.email),
    lastLogin: me?.last_sign_in_at ? new Date(me.last_sign_in_at).toISOString() : "",
    usersActive: num(counts?.users_active), countries: num(counts?.countries), branches: num(counts?.branches),
  };
}
