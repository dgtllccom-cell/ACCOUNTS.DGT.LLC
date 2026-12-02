/**
 * DEV only — drives the Local Purchase 4-step wizard in a real browser and takes screenshots.
 *   BASE=http://localhost:3520 OUT=<dir> LANG_CODE=en W=1440 H=1000 POST=1 node scripts/dev/local-purchase-wizard-ui.mjs
 * Creates one Advance draft through the API (real DEV scope + ledgers), opens it with ?edit=<id>, walks Steps 1-4,
 * saves a report from the UI, verifies, and (POST=1) runs Transfer & Post from the UI and checks the history card.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3520";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const OUT = process.env.OUT || ".tmp/lpw-shots"; fs.mkdirSync(OUT, { recursive: true });
const LANG = process.env.LANG_CODE || "en";
const W = Number(process.env.W || 1440), H = Number(process.env.H || 1000);
const TAG = process.env.TAG || `${LANG}-${W}`;
const DO_POST = process.env.POST === "1";
const env = {};
for (const f of [".env", ".env.local"]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const url = (process.env.DATABASE_URL || env.DATABASE_URL || "").replace(":6543/", ":5432/");
if (!url.includes("csesvyxxjivnkkozgopt") || url.includes("inmayhrxucimxqhgseqi")) throw new Error("Refusing: not the DEV database");
const sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} });
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", `[${TAG}]`, n, d ? "· " + String(d).slice(0, 220) : ""); };

const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const cookieKV = r0.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => x.startsWith("erp_session="));
const token = cookieKV.slice("erp_session=".length);

const [tpl] = await sql`
  select lp.* from local_purchases lp
  join enterprise_accounts dr on dr.code = lp.purchase_account_no and dr.deleted_at is null
  join enterprise_accounts cr on cr.code = lp.sales_account_no and cr.deleted_at is null
  where lp.deleted_at is null and lp.country_branch_id is not null
  order by lp.created_at desc limit 1`;
const today = new Date().toISOString().slice(0, 10);
const later = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const item = { id: crypto.randomUUID(), goodsName: "E2E BASMATI RICE", brand: "E2E", size: "25KG", lotNo: "LOT-E2E", quantityName: "Bags", quantityCount: 40, quantityKgs: 40, weightPerPkg: 25, totalGrossWeight: 1000, emptyKgs: 0, netWeight: 1000, purchaseRate: 2.5, priceType: "per_kg", purchaseCost: 2500, finalCost: 2500, applyTax: "No", taxPercentage: 0, taxAmount: 0 };
const res = await fetch(BASE + "/api/erp/purchases/local-purchase", {
  method: "POST", headers: { cookie: cookieKV, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
  body: JSON.stringify({
    countryId: tpl.country_id, countryBranchId: tpl.country_branch_id, cityBranchId: tpl.city_branch_id || null,
    purchaseAccountNo: tpl.purchase_account_no, salesAccountNo: tpl.sales_account_no, contractNo: `UI-E2E-${Date.now() % 100000}`,
    supplierName: tpl.supplier_name || "E2E Supplier", paymentMode: `Advance (30% Paid: ${today}, Bal Due: ${later})`,
    shippingMode: "Loading by Truck", originCountryName: "Local", advancePercentage: 30, advanceAmount: 750, remainingBalance: 1750,
    quantityName: "Bags", quantityKgs: 40, totalGrossWeight: 1000, emptyKgs: 0, netWeight: 1000, divideKgs: 0, numbers: 0,
    rateType: "per_kg", purchaseRate: 2.5, purchaseCurrency: tpl.purchase_currency || "USD", exchangeRate: Number(tpl.exchange_rate || 1),
    localCurrency: tpl.local_currency || "PKR", purchaseCost: 2500, finalCost: 2500, goodsName: item.goodsName, lineItems: [item],
    truckNo: "QTA-4521", driverName: "E2E Driver", loadingDate: today, loadingDetails: { route: "Quetta → Chaman" }, remarks: "UI E2E — safe to ignore",
  }),
});
const created = await res.json();
const id = created?.data?.purchase?.id || created?.data?.id;
if (!id) throw new Error("draft create failed " + res.status + " " + JSON.stringify(created).slice(0, 300));
fs.appendFileSync(".tmp/lpw-ui-ids.txt", id + "\n");

const b = await chromium.launch();
const mobile = W < 768;
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
await ctx.addCookies([{ name: "erp_session", value: token, domain: "localhost", path: "/" }, { name: "erp_lang", value: LANG, domain: "localhost", path: "/" }]);
await ctx.addInitScript(([l]) => { try { localStorage.setItem("erp_lang", l); localStorage.setItem("erp_app_install_dismissed", "1"); } catch {} }, [LANG]);
const p = await ctx.newPage(); const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
p.on("dialog", (d) => d.accept());
const shot = async (name) => { await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${TAG}-${name}.png`, fullPage: true }); };
const noPending = async (label) => { const t = await p.evaluate(() => document.body.innerText); check(`${label}: no "translation pending" text`, !/translation pending/i.test(t)); };
const overflow = async (label) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check(`${label}: no horizontal page overflow`, o <= 2, `overflow ${o}px`); };

try {
  await p.goto(`${BASE}/dashboard/purchase/local-purchase?edit=${id}`, { waitUntil: "load", timeout: 240000 });
  await p.waitForSelector('[data-testid="lpw-layout"]', { timeout: 120000 });
  await p.waitForTimeout(2500);
  check("draft resumes from ?edit= on Step 1", (await p.getAttribute('[data-testid="lpw-layout"]', "data-step")) === "1");
  if (LANG !== "en") check("RTL direction for " + LANG, LANG === "en" || (await p.evaluate(() => !!document.querySelector('[dir="rtl"]'))) === (["ur", "ar", "fa", "ps"].includes(LANG)));
  check("3 info cards shown", await p.isVisible('[data-testid="lpw-info-cards"]'));
  check("Step 1 condition carried from the saved bill (Advance)", await p.evaluate(() => { const g = document.querySelector('[data-testid="lpw-condition"]'); const c = g?.querySelector('[aria-checked="true"]'); return c?.getAttribute("data-value") === "Advance"; }));
  // Booking No hover/tap → 4 canonical serials (pending before transfer).
  await p.hover('[data-testid="lpw-booking-no"]');
  await p.click('[data-testid="lpw-booking-no"]');
  check("Booking No shows the serial popover", await p.isVisible('[data-testid="lpw-serial-popover"]'));
  await shot("step1");
  await p.keyboard.press("Escape").catch(() => {});
  await p.mouse.click(5, 5);
  await noPending("Step 1"); await overflow("Step 1");

  await p.click('[data-testid="lpw-next-2"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="lpw-layout"]')?.getAttribute("data-step") === "2", null, { timeout: 15000 });
  check("Step 2 goods table lists the saved line", (await p.locator('[data-testid="lpw-goods-row"]').count()) === 1);
  await shot("step2"); await overflow("Step 2");

  await p.click('[data-testid="lpw-next-3"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="lpw-layout"]')?.getAttribute("data-step") === "3", null, { timeout: 15000 });
  check("Step 3 payment form for Advance", await p.isVisible('[data-testid="lpw-payment-form"]'));
  // Edit + Save a report from the UI, then prove it landed in the DB.
  await p.click('[data-testid="lpw-report-loading-edit"]');
  const txt = `UI loading report ${LANG} ${Date.now() % 10000}`;
  await p.fill('[data-testid="lpw-report-loading-text"]', txt);
  await p.click('[data-testid="lpw-report-loading-save"]');
  await p.waitForSelector('[data-testid="lpw-notice"][data-tone="ok"]', { timeout: 60000 }).catch(() => {});
  let row = null;
  for (let i = 0; i < 20; i++) { [row] = await sql`select loading_details from local_purchases where id = ${id}`; if (row.loading_details?.reports?.loading?.text === txt) break; await p.waitForTimeout(1000); }
  check("report saved from UI persists on the same bill", row.loading_details?.reports?.loading?.text === txt, JSON.stringify(row.loading_details?.reports || {}).slice(0, 120));
  await shot("step3"); await noPending("Step 3"); await overflow("Step 3");

  await p.click('[data-testid="lpw-next-4"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="lpw-layout"]')?.getAttribute("data-step") === "4", null, { timeout: 15000 });
  check("Step 4 invoice shows the saved report read-only", (await p.textContent('[data-testid="lpw-ro-loading"]'))?.includes(txt));
  check("Transfer buttons locked until Confirm & Verify", await p.isDisabled('[data-testid="lpw-transfer-post"]'));
  await p.selectOption('[data-testid="lpw-confirm-condition"]', "Credit");
  check("conflicting condition is flagged and blocks verify", (await p.isVisible('[data-testid="lpw-confirm-mismatch"]')) && (await p.isDisabled('[data-testid="lpw-confirm-verify"]')));
  await p.selectOption('[data-testid="lpw-confirm-condition"]', "Advance");
  await p.click('[data-testid="lpw-confirm-verify"]');
  const unlocked = await p.waitForSelector('[data-testid="lpw-transfer-post"]:not([disabled])', { timeout: 10000 }).then(() => true).catch(() => false);
  check("Confirm & Verify unlocks Transfer & Post", unlocked);
  await p.waitForSelector('[data-testid="lpw-posting-history"]', { timeout: 15000 });
  await shot("step4"); await noPending("Step 4"); await overflow("Step 4");

  if (DO_POST) {
    await p.click('[data-testid="lpw-transfer-post"]');
    await p.click('[data-testid="lpw-confirm-transfer"]');
    await p.waitForFunction(() => document.querySelector('[data-testid="lpw-history-body"]')?.getAttribute("data-stage") === "posted", null, { timeout: 90000 });
    const [pr] = await sql`select status, roznamcha_entry_id from local_purchases where id = ${id}`;
    const lines = pr.roznamcha_entry_id ? await sql`select entry_serial_number, debit::float d, credit::float c from roznamcha_lines where roznamcha_entry_id = ${pr.roznamcha_entry_id}` : [];
    const dr = lines.find((l) => l.d > 0)?.entry_serial_number, cr = lines.find((l) => l.c > 0)?.entry_serial_number;
    const uiDr = (await p.textContent('[data-testid="lpw-dr-serial"]'))?.trim(), uiCr = (await p.textContent('[data-testid="lpw-cr-serial"]'))?.trim();
    check("UI Transfer & Post → DB posted with real DR/CR", pr.status === "posted" && dr && cr, `${pr.status} DR ${dr} CR ${cr}`);
    check("history card shows the DB DR/CR serials", uiDr?.includes(dr) && uiCr?.includes(cr), `${uiDr} / ${uiCr}`);
    check("Transfer & Post locked after posting", await p.isDisabled('[data-testid="lpw-transfer-post"]'));
    await shot("posted");
  }
  check("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
} catch (e) {
  fail++; console.log("FATAL", e?.message || e);
  await p.screenshot({ path: `${OUT}/${TAG}-FATAL.png`, fullPage: true }).catch(() => {});
} finally {
  await b.close();
  const [st] = await sql`select status from local_purchases where id = ${id}`;
  if (st?.status === "draft") await sql`update local_purchases set deleted_at = now() where id = ${id}`.catch(() => {});
  await sql.end({ timeout: 5 });
  console.log(`\n[${TAG}] ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
