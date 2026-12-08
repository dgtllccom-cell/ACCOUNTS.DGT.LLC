/**
 * DEV only — Local Purchase Transfer & Verification in a real browser, plus the rules through the API.
 *   BASE=http://localhost:3571 OUT=<dir> node scripts/dev/local-purchase-transfer-e2e.mjs
 */
import fs from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3571";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const OUT = process.env.OUT || ".tmp/lptv"; fs.mkdirSync(OUT, { recursive: true });
const env = {};
for (const f of [".env", ".env.local"]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const url = (env.DATABASE_URL || "").replace(":6543/", ":5432/");
if (!url.includes("csesvyxxjivnkkozgopt") || url.includes("inmayhrxucimxqhgseqi")) throw new Error("Refusing: not the DEV database");
const sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} });
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, ok && !d ? "" : "· " + String(d).slice(0, 260)); };

const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const cookie = r0.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => x.startsWith("erp_session="));
const api = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok && j.ok !== false, data: j.data ?? j, err: j?.error?.message || JSON.stringify(j?.error ?? "") };
};

const [tpl] = await sql`select lp.* from local_purchases lp where lp.status = 'posted' and lp.deleted_at is null and lp.country_branch_id is not null and lp.remarks like '%E2E%' order by lp.created_at desc limit 1`;
const today = new Date().toISOString().slice(0, 10);
async function bill(lines, over = {}) {
  const items = lines.map(([name, qty]) => ({ id: crypto.randomUUID(), goodsName: name, brand: "E2E", size: "25KG", quantityName: "Bags", quantityCount: qty, quantityKgs: qty, weightPerPkg: 25, totalGrossWeight: qty * 25.5, emptyKgs: qty * 0.5, netWeight: qty * 25, purchaseRate: 2.5, priceType: "per_kg", purchaseCost: qty * 62.5, finalCost: qty * 62.5, applyTax: "No", taxPercentage: 0, taxAmount: 0 }));
  const q = lines.reduce((a, l) => a + l[1], 0);
  const c = await api("POST", "/api/erp/purchases/local-purchase", {
    countryId: tpl.country_id, countryBranchId: tpl.country_branch_id, cityBranchId: tpl.city_branch_id || null,
    purchaseAccountNo: tpl.purchase_account_no, salesAccountNo: tpl.sales_account_no, contractNo: `TRF-E2E-${Date.now() % 1000000}`,
    supplierName: tpl.supplier_name || "E2E Supplier", paymentMode: `Credit (Due: ${today})`, shippingMode: "Loading by Truck", originCountryName: "Local",
    quantityName: "Bags", quantityKgs: q, totalGrossWeight: q * 25.5, emptyKgs: q * 0.5, netWeight: q * 25, divideKgs: 0, numbers: 0,
    rateType: "per_kg", purchaseRate: 2.5, purchaseCurrency: tpl.purchase_currency, exchangeRate: Number(tpl.exchange_rate || 1), localCurrency: tpl.local_currency,
    purchaseCost: q * 62.5, finalCost: q * 62.5, goodsName: lines.map((l) => l[0]).join(" + "), lineItems: items, truckNo: "QTA-4521", driverName: "E2E Driver", loadingDate: today,
    loadingDetails: {}, remarks: "Transfer E2E — safe to ignore", ...over,
  });
  const id = c.data?.purchase?.id || c.data?.id;
  if (!id) throw new Error("create failed " + c.err);
  const a = await api("POST", "/api/erp/purchases/local-purchase/accept", { purchaseId: id });
  const t = await api("POST", "/api/erp/purchases/local-purchase/transfer", { purchaseId: id, reviewed: true });
  if (!t.ok) throw new Error(`post failed: accept ${a.err} / transfer ${t.err}`);
  return id;
}
const stock = async (id) => {
  const rows = await sql`select l.id, l.qty_purchased::float8 bought, coalesce(sum(s.qty),0)::float8 held, coalesce(sum(s.qty) filter (where s.state='available'),0)::float8 free from purchase_lots l left join lot_stock s on s.lot_id=l.id where l.local_purchase_id=${id} group by l.id order by l.line_key`;
  return { rows, balanced: rows.length > 0 && rows.every((r) => Math.abs(r.bought - r.held) < 1e-4), free: rows.reduce((a, r) => a + r.free, 0) };
};
const roz = async (id) => Number((await sql`select count(*)::int c from roznamcha_entries where source_transaction_id::text=${id} and deleted_at is null`)[0].c);
const loadIt = (id, qty) => api("POST", "/api/erp/purchases/local-purchase/destination-stage", { purchaseId: id, stage: "loading", loadingEntry: { loadingDate: today, loadedQuantity: qty, truckNo: "T-1", remarks: "e2e", transferTo: "Quetta" } });
const flow = (id, body) => api("POST", `/api/erp/purchases/local-purchase/${id}/transfer-flow`, body);

const b = await chromium.launch();
const open = async (id, lang = "en", w = 1448, h = 1000) => {
  const mobile = w < 768;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await ctx.addCookies([{ name: "erp_session", value: cookie.slice(12), domain: "localhost", path: "/" }, { name: "erp_lang", value: lang, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(([l]) => { try { localStorage.setItem("erp_lang", l); localStorage.setItem("erp_app_install_dismissed", "1"); } catch {} }, [lang]);
  const p = await ctx.newPage();
  p.errs = [];
  p.on("pageerror", (e) => p.errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/dashboard/purchase/local-purchase/${id}/goods-transfer`, { waitUntil: "load", timeout: 180000 });
  await p.waitForSelector('[data-testid="lptv-page"]', { timeout: 90000 });
  await p.waitForTimeout(1500);
  return p;
};
const stage = (p, want) => p.waitForFunction((x) => document.querySelector('[data-testid="lptv-page"]')?.getAttribute("data-stage") === x, want, { timeout: 60000 }).then(() => true).catch(async () => { console.log("   toast:", await p.textContent('[data-testid="lptv-toast"]').catch(() => "none")); return false; });
const shot = async (p, n) => { await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const tidy = async (p, n) => {
  const o = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, t: document.body.innerText }));
  check(`${n}: no sideways scroll, no missing translation, no page error`, o.x <= 2 && !/translation pending|lptv\./i.test(o.t) && !p.errs.length, `x=${o.x} ${p.errs[0] ?? ""}`);
};

try {
  const [wh] = await sql`select id from warehouses where deleted_at is null and coalesce(is_active,true) and country_id=${tpl.country_id} limit 1`;
  const [abroad] = await sql`select id from countries where deleted_at is null and id<>${tpl.country_id} order by name limit 1`;

  // ── 1. In the browser: Purchase → Loading → Warehouse (with shortage) → Stock → reverse ──
  const A = await bill([["E2E BASMATI RICE", 40]]);
  const posted = await roz(A);
  const p = await open(A);
  check("a new bill opens as Ready", (await p.getAttribute('[data-testid="lptv-page"]', "data-stage")) === "ready");
  check("confirm is locked until the form and checklist are complete", await p.isDisabled('[data-testid="lptv-confirm"]'));
  check("quantity is filled with what is left (40)", (await p.inputValue('[data-testid="lptv-qty"]')) === "40");
  await shot(p, "1-ready-en"); await tidy(p, "ready");
  if (!(await p.inputValue('[data-testid="lptv-branch"]'))) await p.selectOption('[data-testid="lptv-branch"]', { index: 1 });
  await p.fill('[data-testid="lptv-note"]', "Load today");
  for (const c of await p.locator('[data-testid="lptv-check"]').all()) await c.check();
  await p.locator('[data-testid="lptv-confirm"]').dblclick();
  check("Loading saved from the page", await stage(p, "loaded"));
  const [la] = await sql`select loading_details from local_purchases where id=${A}`;
  check("double click made ONE loading entry", la.loading_details.entries?.length === 1, JSON.stringify(la.loading_details.entries?.length));
  await shot(p, "2-loaded-en"); await tidy(p, "loaded");

  await p.click('[data-testid="lptv-next"]');
  await p.selectOption('[data-testid="lptv-warehouse"]', { index: 1 });
  await p.fill('[data-testid="lptv-qty"]', "38");
  await p.fill('[data-testid="lptv-note"]', "2 bags torn");
  await shot(p, "3-receive-en"); await tidy(p, "receive form");
  await p.locator('[data-testid="lptv-confirm"]').dblclick();
  check("Warehouse receipt completes the bill", await stage(p, "complete"));
  let st = await stock(A);
  check("38 can be sold, 2 are shortage, lot still adds up to 40", st.balanced && st.free === 38, JSON.stringify(st.rows));
  check("no financial entry was posted by the transfer", (await roz(A)) === posted);
  await shot(p, "4-complete-en"); await tidy(p, "complete");
  const sale = await p.getAttribute('[data-testid="lptv-sale-link"]', "href");
  check("Sale link carries the exact lot and place", /lotId=.+&wh=.+mode=local/.test(sale ?? ""), sale);

  await p.click('[data-testid="lptv-reverse"]'); await p.fill('[data-testid="lptv-reason"]', "wrong count"); await p.click('[data-testid="lptv-reverse-ok"]');
  check("reverse brings the goods back to Loading", await stage(p, "loaded"));
  st = await stock(A);
  check("stock after reversal still adds up", st.balanced && st.free === 40, JSON.stringify(st.rows));
  await p.click('[data-testid="lptv-reverse"]'); await p.fill('[data-testid="lptv-reason"]', "wrong truck"); await p.click('[data-testid="lptv-reverse-ok"]');
  check("loading itself can be reversed", await stage(p, "ready"));
  const again = await loadIt(A, 40);
  check("and loaded again", again.ok, again.err);
  await p.reload(); await p.waitForSelector('[data-testid="lptv-next"]', { timeout: 60000 }); await p.click('[data-testid="lptv-next"]'); await p.click('[data-testid="lptv-tile-export"]');
  await p.selectOption('[data-testid="lptv-country"]', { index: 1 }); await p.fill('[data-testid="lptv-border"]', "Chaman"); await p.fill('[data-testid="lptv-vehicle"]', "AFG-77"); await p.fill('[data-testid="lptv-note"]', "export");
  await shot(p, "5-export-form-en");
  await p.click('[data-testid="lptv-confirm"]');
  check("Export from the page completes the bill", await stage(p, "complete"));
  st = await stock(A);
  check("exported goods stay sellable for the Export Sales Order", st.balanced && st.free === 40 && /mode=export/.test((await p.getAttribute('[data-testid="lptv-sale-link"]', "href")) ?? ""));
  await shot(p, "6-exported-en");
  check("the sale form opens with this lot", await (async () => { await p.click('[data-testid="lptv-sale-link"]'); await p.waitForURL(/new-sales-booking-order/, { timeout: 60000 }); await p.waitForTimeout(12000); await shot(p, "9-sale-form"); const t = await p.evaluate(() => document.body.innerText + [...document.querySelectorAll("input")].map((i) => i.value).join(" ")); return /BASMATI/i.test(t); })());

  // ── 2. Rules through the API, bill with two goods lines ──
  const B = await bill([["E2E RICE A", 30], ["E2E RICE B", 20]]);
  const g = async () => (await api("GET", `/api/erp/purchases/local-purchase/${B}/goods-transfer`)).data;
  const lots = (await g()).lots.sort((a, c) => c.qty_purchased - a.qty_purchased);
  const recv = (items, o = {}) => ({ action: "receive", kind: "warehouse", warehouseId: wh.id, items, netWt: null, date: today, note: "e2e", key: crypto.randomUUID(), ...o });
  let r = await flow(B, recv([{ lotId: lots[0].id, qty: 5 }], { kind: "export", exportCountryId: abroad.id, border: "x", truck: "y" }));
  check("export before loading is refused", r.status === 422, r.err);
  r = await loadIt(B, 60); check("loading more than bought is refused", !r.ok, r.err);
  r = await loadIt(B, 35); check("part of the bill is loaded", r.ok, r.err);
  r = await flow(B, recv([{ lotId: lots[0].id, qty: 30 }, { lotId: lots[1].id, qty: 20 }])); check("receiving more than was loaded is refused", r.status === 422, r.err);
  const body = recv([{ lotId: lots[0].id, qty: 30 }, { lotId: lots[1].id, qty: 5 }]);
  const par = await Promise.all([1, 2, 3, 4].map(() => flow(B, body)));
  const n = Number((await sql`select count(*)::int c from goods_transfers where local_purchase_id=${B}`)[0].c);
  check("the same confirmation sent 4 times moves the goods once", n === 2 && par.every((x) => x.ok), `rows=${n} ${par.map((x) => x.status)}`);
  const q = await open(B);
  check("the rest can only be loaded, not received directly", (await q.isDisabled('[data-testid="lptv-tile-warehouse"]')) && (await q.inputValue('[data-testid="lptv-qty"]')) === "15");
  await shot(q, "7-partial-en");
  r = await loadIt(B, 15); check("the rest is loaded", r.ok, r.err);
  r = await flow(B, recv([{ lotId: lots[1].id, qty: 15 }])); check("and received", r.ok, r.err);
  st = await stock(B); check("two-line bill: every lot adds up", st.balanced && st.free === 50, JSON.stringify(st.rows));
  const [bs] = await sql`select warehouse_transfer_status w, loading_status l from local_purchases where id=${B}`;
  check("Loading and Warehouse queues show it completed", bs.w === "completed" && bs.l === "completed", JSON.stringify(bs));

  // ── 3. Straight to a warehouse, then no loading ──
  const C = await bill([["E2E DATES", 10]]);
  const cl = (await api("GET", `/api/erp/purchases/local-purchase/${C}/goods-transfer`)).data.lots[0];
  r = await flow(C, recv([{ lotId: cl.id, qty: 10 }])); check("direct warehouse receipt", r.ok, r.err);
  r = await loadIt(C, 1); check("goods already received cannot be loaded", !r.ok, r.err);

  // ── 4. Languages and phone ──
  const D = await bill([["E2E BASMATI RICE", 40]]); await loadIt(D, 40);
  for (const [lang, w, h] of [["ur", 1448, 1000], ["ar", 1448, 1000], ["fa", 1448, 1000], ["ps", 1448, 1000], ["en", 390, 844], ["ur", 390, 844]]) {
    const x = await open(D, lang, w, h);
    await x.click('[data-testid="lptv-next"]');
    await shot(x, `8-${lang}-${w}`); await tidy(x, `${lang} ${w}px`);
    await x.context().close();
  }
} catch (e) {
  fail++; console.log("FATAL", e?.stack || e);
  for (const c of b.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: `${OUT}/FATAL.png`, fullPage: true }).catch(() => {});
} finally {
  await b.close(); await sql.end({ timeout: 5 });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
