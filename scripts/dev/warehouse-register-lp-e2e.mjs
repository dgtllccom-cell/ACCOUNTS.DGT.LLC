/**
 * DEV only — Warehouse Register bill view for a Local Purchase: confirm → loading appears → sale appears.
 *   BASE=http://localhost:3547 node scripts/dev/warehouse-register-lp-e2e.mjs
 * Creates a Local Purchase through the API, posts it, loads it through the real Local Purchase Loading route,
 * then sells it with a sales order that names the bill (as the Sales Order wizard does), checking the register each time.
 * The test sales order is soft-deleted at the end; the posted bill stays (its Roznamcha entry is real).
 */
import fs from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";

const BASE = process.env.BASE || "http://localhost:3547";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const env = {};
for (const f of [".env", ".env.local"]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const url = (process.env.DATABASE_URL || env.DATABASE_URL || "").replace(":6543/", ":5432/");
if (!url.includes("csesvyxxjivnkkozgopt") || url.includes("inmayhrxucimxqhgseqi")) throw new Error("Refusing: not the DEV database");
const sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} });
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, d ? "· " + String(d).slice(0, 240) : ""); };

const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const cookie = r0.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => x.startsWith("erp_session="));
const api = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j, msg: j?.error?.message || j?.message || "" };
};
const register = async (id) => (await api("GET", `/api/erp/stock/warehouse-register/detail?kind=bill&type=local&id=${id}&lang=en`)).j?.data?.detail;

const [tpl] = await sql`
  select lp.* from local_purchases lp
  join enterprise_accounts dr on dr.code = lp.purchase_account_no and dr.deleted_at is null
  join enterprise_accounts cr on cr.code = lp.sales_account_no and cr.deleted_at is null
  where lp.deleted_at is null and lp.country_branch_id is not null order by lp.created_at desc limit 1`;
const today = new Date().toISOString().slice(0, 10);
const QTY = 120;
let saleId = null;
try {
  const line = { id: crypto.randomUUID(), goodsName: "E2E WALNUT KERNEL", quantityName: "Cartons", quantityCount: QTY, quantityKgs: QTY, totalGrossWeight: 1230, netWeight: 1200, purchaseRate: 10, purchaseCost: 12000, finalCost: 12000 };
  const c = await api("POST", "/api/erp/purchases/local-purchase", {
    countryId: tpl.country_id, countryBranchId: tpl.country_branch_id, cityBranchId: tpl.city_branch_id || null,
    purchaseAccountNo: tpl.purchase_account_no, salesAccountNo: tpl.sales_account_no, contractNo: `WR-E2E-${Date.now() % 100000}`,
    supplierName: "E2E Supplier", paymentMode: `Credit (Due: ${today})`, shippingMode: "Loading", originCountryName: "Local",
    quantityName: "Cartons", quantityKgs: QTY, totalGrossWeight: 1230, emptyKgs: 0, netWeight: 1200, divideKgs: 1, numbers: QTY,
    rateType: "per_kg", purchaseRate: 10, purchaseCurrency: tpl.purchase_currency || "AED", exchangeRate: Number(tpl.exchange_rate || 1),
    localCurrency: tpl.local_currency || "AED", purchaseCost: 12000, finalCost: 12000, goodsName: line.goodsName, lineItems: [line],
    loadingDetails: { shipmentType: "Loading by Truck" }, remarks: "Warehouse register E2E — safe to ignore",
  });
  const id = c.j?.data?.purchase?.id || c.j?.data?.id;
  check("bill created", c.status < 300 && id, `${c.status} ${c.msg}`);
  const acc = await api("POST", "/api/erp/purchases/local-purchase/accept", { purchaseId: id });
  const tr = await api("POST", "/api/erp/purchases/local-purchase/transfer", { purchaseId: id, reviewed: true });
  const [b] = await sql`select status, journal_serial_no from local_purchases where id = ${id}`;
  check("bill confirmed (posted)", acc.status < 300 && tr.status < 300 && b.status === "posted", `${acc.status}/${tr.status} ${tr.msg} ${b.status}`);

  let d = await register(id);
  check("register before loading: no loading rows, no sales", d && d.loads.length === 0 && d.sales.length === 0, JSON.stringify(d?.quantities));

  const ld = await api("POST", "/api/erp/purchases/local-purchase/destination-stage", {
    purchaseId: id, stage: "loading",
    loadingEntry: { loadingDate: today, truckNo: "E2E-0001", driverName: "E2E Driver", blOrContainerNo: "CONT-E2E", route: "Local → Warehouse", loadedQuantity: QTY, grossWeight: 1230, netWeight: 1200 },
  });
  check("loading saved through the Local Purchase Loading route", ld.status < 300, `${ld.status} ${ld.msg}`);
  d = await register(id);
  const l0 = d?.loads?.[0];
  check("register shows the loading entry", d.loads.length === 1 && l0.qty === QTY && l0.truck === "E2E-0001" && l0.linkable === false, JSON.stringify(l0));
  check("loaded quantity counts it", d.quantities.loaded === QTY, JSON.stringify(d.quantities));

  const s = await api("POST", "/api/erp/sales/orders", {
    countryId: tpl.country_id, countryBranchId: tpl.country_branch_id, cityBranchId: tpl.city_branch_id || undefined,
    orderDate: today, customerName: "E2E CUSTOMER", quantity: QTY, totalWeight: 1200, currencyCode: tpl.purchase_currency || "AED", orderTotal: 14400,
    formData: {
      form: { lotPurchaseId: id, saleSource: "lot", stockSource: "lot", salesDate: today },
      goodsEntries: [{ goodsName: line.goodsName, quantity: QTY, qtyNo: QTY, qtyName: "Cartons", netWeight: 1200, finalAmount: 14400, saleSource: "lot" }],
    },
  });
  saleId = s.j?.data?.salesOrderId || s.j?.data?.order?.id || s.j?.data?.id || s.j?.data?.salesOrder?.id || null;
  check("sale saved through the Sales Orders route", s.status < 300 && saleId, `${s.status} ${s.msg} ${JSON.stringify(s.j?.data || {}).slice(0, 120)}`);
  d = await register(id);
  const s0 = d?.sales?.[0];
  check("register shows the sale below", d.sales.length === 1 && s0.qty === QTY && s0.customer === "E2E CUSTOMER", JSON.stringify(s0));
  check("sold quantity and remaining balance follow the sale", d.quantities.sold === QTY && d.quantities.remaining === 0, JSON.stringify(d.quantities));
  console.log(`   bill ${b.journal_serial_no} · page /dashboard/stock/warehouse-register/view?kind=bill&type=local&id=${id}`);
  fs.writeFileSync(".tmp/wr-e2e-bill.txt", id);
} catch (e) { fail++; console.log("FATAL", e?.stack || e); }
finally {
  if (saleId && !process.argv.includes("--keep")) await sql`update sales_orders set deleted_at = now() where id = ${saleId}`.catch(() => {});
  console.log(`\n${pass} passed, ${fail} failed`);
  await sql.end({ timeout: 5 });
  process.exit(fail ? 1 : 0);
}
