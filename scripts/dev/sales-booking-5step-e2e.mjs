/**
 * DEV only — the 5-step Sales Booking Order (Booking → Goods → Shipping & Payment → Reports → Verify), driven in a real browser
 * against the real routes, then checked in the DEV database.
 *   BASE=http://localhost:3560 OUT=.tmp/sbk-e2e LANGS=en,ur WIDTHS=1440,390 node scripts/dev/sales-booking-5step-e2e.mjs
 * The first language/width pair creates and transfers a booking; every pair then reopens that booking at each step for screenshots.
 * Checks: a new booking opens empty; the DR/CR cards show the accounts' own linked company; each step saves a draft that resumes;
 * Transfer stays disabled until the checklist is confirmed; the transfer posts once (a second POST is refused); the Roznamcha
 * DR/CR rows shown on Step 5 are the real roznamcha_lines rows of the posted entry.
 */
import fs from "node:fs";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.env.BASE || "http://localhost:3560";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const OUT = process.env.OUT || ".tmp/sbk-e2e"; fs.mkdirSync(OUT, { recursive: true });
const LANGS = (process.env.LANGS || "en,ur").split(",");
const WIDTHS = (process.env.WIDTHS || "1440,390").split(",").map(Number);
const CUSTOMER = process.env.CUSTOMER || "AE-DEI-S-084";
const SALES = process.env.SALES || "AE-DEI-PS-090";
const SCOPE = { country: "United Arab Emirates", main: "United Arab Emirates Main Branch", city: "Deira Dubai City Branch" };
const OTHER_BRANCH = "UAE-DUB-AC-0003"; // an account of another city branch: must not be offered
// DEV fixture: the sales account is linked to a demo company that has an address, phone and email (removed again at the end)
const FIXTURE_COMPANY = "DEV-DEMO-AE-COMPANY-01";
const RATE = 3.673;

const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const dbUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL;
if (!dbUrl || !/csesvyxx/.test(dbUrl)) throw new Error("DEV database only");
const sql = postgres(dbUrl, { max: 2, prepare: false });

const results = [];
const check = (group, name, ok, detail = "") => { results.push({ group, name, ok: !!ok, detail: String(detail).slice(0, 240) }); console.log(ok ? "PASS" : "FAIL", `[${group}]`, name, detail ? "· " + String(detail).slice(0, 200) : ""); };

const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const token = r0.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.startsWith("erp_session=")).slice(12);
const api = async (method, path, body, lang = "en") => {
  const x = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie: `erp_session=${token}; erp_lang=${lang}` }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(180000) });
  let j = null; try { j = await x.json(); } catch {}
  return { status: x.status, j, msg: j?.error?.message || j?.message || "", code: j?.error?.code };
};

await sql`update enterprise_accounts set company_id = (select id from companies where name = ${FIXTURE_COMPANY} and deleted_at is null limit 1) where code = ${SALES} and company_id is null`;
const removeFixture = () => sql`update enterprise_accounts set company_id = null where code = ${SALES} and company_id = (select id from companies where name = ${FIXTURE_COMPANY} and deleted_at is null limit 1)`;

// ── account-profile API: company only from the account's own link ──
const companyOf = {};
for (const code of [CUSTOMER, SALES]) {
  const p = await api("GET", `/api/erp/sales/account-profile?code=${code}&lang=en`);
  const [db] = await sql`select coalesce(c.name, (select c2.name from account_companies ac join companies c2 on c2.id = ac.company_id where ac.account_id = a.id order by ac.created_at limit 1)) as company
    from enterprise_accounts a left join companies c on c.id = a.company_id where a.code = ${code}`;
  companyOf[code] = db?.company ?? null;
  check("api", `account-profile ${code} returns the account's own company (or none)`, p.status === 200 && (p.j?.data?.company?.name ?? null) === (db?.company ?? null), `${p.j?.data?.company?.name} vs ${db?.company}`);
}

const browser = await chromium.launch();
async function openPage(lang, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 1000 }, deviceScaleFactor: width < 600 ? 2 : 1, isMobile: width < 600, hasTouch: width < 600 });
  await ctx.addCookies([{ name: "erp_session", value: token, domain: "localhost", path: "/" }, { name: "erp_lang", value: lang, domain: "localhost", path: "/" }]);
  await ctx.addInitScript((l) => { try { localStorage.setItem("erp_lang", l); localStorage.setItem("erp_app_install_dismissed", "1"); } catch {} }, lang);
  const page = await ctx.newPage();
  page.errs = []; page.dialogs = [];
  page.on("pageerror", (e) => page.errs.push(String(e.message).slice(0, 200)));
  page.on("dialog", (d) => { page.dialogs.push(d.message()); void d.accept(); });
  return { ctx, page };
}
const T = (page, id) => page.locator(`[data-testid="${id}"]`);
const settle = (page, ms = 1500) => page.waitForTimeout(ms);
async function waitFor(fn, tries = 60, ms = 1000) { for (let i = 0; i < tries; i++) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, ms)); } return false; }

async function chooseScope(page) {
  // Super Admin: the working-scope modal opens once the country list has loaded
  const title = page.getByText("Super Admin: Select Working Scope").first();
  if (!(await waitFor(async () => title.isVisible(), 40))) return;
  const dlg = title.locator("xpath=ancestor::div[.//select][1]");
  const selects = dlg.locator("select");
  const pickByText = async (i, text) => {
    await waitFor(async () => (await selects.nth(i).locator("option").count()) > 1, 30);
    // exact name first, then "Name (CODE)", then a substring ("Dubai" must not pick "Deira Dubai City Branch")
    const val = await selects.nth(i).evaluate((el, t) => {
      const opts = [...el.options].filter((x) => x.value);
      const label = (x) => x.textContent.trim();
      const o = opts.find((x) => label(x) === t) || opts.find((x) => label(x).startsWith(`${t} `) || label(x).startsWith(`${t}(`)) || opts.find((x) => label(x).includes(t));
      return o ? o.value : opts[0]?.value;
    }, text);
    await selects.nth(i).selectOption(val);
  };
  await pickByText(0, SCOPE.country);
  await pickByText(1, SCOPE.main);
  await pickByText(2, SCOPE.city);
  await dlg.locator("button").last().click();
  await settle(page, 3000);
}
async function pickAccount(page, wrapId, code) {
  await T(page, wrapId).locator("button").first().click();
  await settle(page, 800);
  await page.locator("[cmdk-input]").last().fill(code);
  await waitFor(async () => (await page.locator("[cmdk-item]").filter({ hasText: code }).count()) > 0, 30);
  await page.locator("[cmdk-item]").filter({ hasText: code }).first().click();
  await settle(page, 1200);
}

// ── 1. create + transfer (first language / width) ──
const { ctx, page } = await openPage("en", 1440);
process.on("uncaughtException", async (e) => { console.error(e); await removeFixture().catch(() => {}); await page.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {}); process.exit(1); });
await page.goto(`${BASE}/dashboard/sales/new-sales-booking-order`, { waitUntil: "domcontentloaded", timeout: 180000 });
await waitFor(async () => page.getByRole("button", { name: /New Booking/ }).first().isVisible(), 60);
// the list re-lays out while it loads, so the first click can miss: click until the menu is open
await waitFor(async () => {
  const openForm = page.getByText("Open Form", { exact: true }).first();
  if (!(await openForm.isVisible())) { await page.getByRole("button", { name: /New Booking/ }).first().click(); await settle(page, 1500); }
  return openForm.isVisible();
}, 20);
await page.getByText("Open Form", { exact: true }).first().click();
await chooseScope(page);
check("ui", "the 5-step Sales Booking opens", await waitFor(async () => T(page, "sales-booking-5step").isVisible(), 60));
const empty = await page.evaluate(() => document.body.innerText);
check("ui", "[step 1] a new booking opens empty (no demo goods)", (await T(page, "sbk-goods-row").count()) === 0 && !/Almond Kernel|Pistachio|Raisins/.test(empty));

await T(page, "sbk-customer-picker").locator("button").first().click();
await waitFor(async () => (await page.locator("[cmdk-item]").count()) > 1, 60);
await page.locator("[cmdk-input]").last().fill(OTHER_BRANCH);
await settle(page, 1500);
check("ui", "[step 1] an account of another branch is not offered", (await page.locator("[cmdk-item]").filter({ hasText: OTHER_BRANCH }).count()) === 0);
await page.keyboard.press("Escape");
await settle(page, 500);
await pickAccount(page, "sbk-customer-picker", CUSTOMER);
await pickAccount(page, "sbk-sales-picker", SALES);
await T(page, "sbk-sales-currency").selectOption("USD");
await settle(page, 500);
const finalSel = page.locator('[data-testid="sbk-final-currency"]');
if (await finalSel.count()) await finalSel.selectOption("AED").catch(() => {});
await page.locator('[data-testid="sbk-rate"]').fill(String(RATE)).catch(() => {});
await T(page, "sbk-op-mul").click();
const companyRe = (code) => {
  const name = companyOf[code];
  return name ? { test: (text) => text.replace(/\s+/g, " ").includes(`Company : ${name}`) } : /No company is linked/;
};
const custRe = companyRe(CUSTOMER), salesRe = companyRe(SALES);
await waitFor(async () => custRe.test(await T(page, "sbk-card-customer").innerText()) && salesRe.test(await T(page, "sbk-card-sales").innerText()), 150);
const custCard = await T(page, "sbk-card-customer").innerText();
const salesCard = await T(page, "sbk-card-sales").innerText();
check("ui", "[step 1] DR card shows the customer's own linked company (or 'no company linked')", custRe.test(custCard), custCard.replace(/\s+/g, " ").slice(0, 160));
check("ui", "[step 1] CR card shows the sales account's own linked company (or 'no company linked')", salesRe.test(salesCard), salesCard.replace(/\s+/g, " ").slice(0, 160));
const [wc] = await sql`select c.address, c.contacts from enterprise_accounts a join companies c on c.id = a.company_id where a.code = ${SALES}`;
const flat = salesCard.replace(/\s+/g, " ");
check("ui", "[step 1] Company Details show the linked company's real address, contact and email", wc && [wc.address, ...wc.contacts.map((c) => c.value)].every((v) => flat.includes(v)), flat);
await page.screenshot({ path: `${OUT}/step1-filled-en-1440.png`, fullPage: true });
await T(page, "sbk-next").click();
check("ui", "[step 1→2] Next saves the booking and opens Goods", await waitFor(async () => T(page, "sbk-step-2").isVisible(), 90), page.dialogs.slice(-1)[0] || "");
await waitFor(async () => /salesOrder(Id|No)=/.test(page.url()) || (await page.evaluate(() => document.body.innerText.match(/SO-\d{6,}/)?.[0] || "")) !== "", 30);
const orderNo = await page.evaluate(() => document.body.innerText.match(/SO-\d{6,}/)?.[0] || "");
check("ui", "[step 1] the booking got a real serial", /^SO-\d+/.test(orderNo), orderNo);

// goods: first warehouse lot with stock
const search = T(page, "sales-item-search");
let lotNo = "";
for (const q of ["a", "e", "o"]) {
  await search.fill(""); await search.click(); await search.fill(q);
  if (await waitFor(async () => (await T(page, "sales-item-suggestions").locator("button, li").count()) > 0, 30)) {
    await T(page, "sales-item-suggestions").locator("button, li").first().click();
    break;
  }
}
await settle(page, 1500);
lotNo = await page.evaluate(() => document.querySelector('[data-testid="sbk-step-2"] bdi.font-mono')?.textContent || "");
await T(page, "sbk-qty").fill("2");
await T(page, "sbk-price").fill("150");
await T(page, "sbk-add-item").click();
await settle(page, 1200);
check("ui", "[step 2] the goods item is added to the lot-wise table with a Total row", (await T(page, "sbk-goods-row").count()) === 1 && (await T(page, "sbk-goods-total").isVisible()), lotNo);
await T(page, "sbk-next").click();
check("ui", "[step 2→3] Next saves and opens Shipping & Payment", await waitFor(async () => T(page, "sbk-step-3").isVisible(), 90));

// shipping & payment
await T(page, "sbk-ship-type").selectOption("By Sea");
await T(page, "sbk-loading-date").fill(new Date().toISOString().slice(0, 10));
await T(page, "sbk-receiving-date").fill(new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10));
/** pick from a SearchSelect inside the wrapper: open it, type, click the first matching option (or the first option) */
const pickSearch = async (wrapper, text) => {
  await wrapper.locator("button").first().click();
  await settle(page, 600);
  if (text) await page.locator("[cmdk-input]").last().fill(text);
  // a real option, never the "Add new …" entry shown while the list is still loading
  const hit = page.locator("[cmdk-item]").filter({ hasNotText: /Add new/i }).filter({ hasText: text || /./ });
  await waitFor(async () => (await hit.count()) > 0, 60);
  await hit.first().click();
  await settle(page, 1200);
};
const routeSel = async (testPrefix, countryText) => {
  await pickSearch(page.locator(`[data-testid="${testPrefix}-country"]`), countryText);
  await pickSearch(page.locator(`[data-testid="${testPrefix}-location"]`), "");
};
await routeSel("sales-booking-loading-route", "United Arab Emirates");
await routeSel("sales-booking-receiving-route", "Pakistan");
await waitFor(async () => (await T(page, "sbk-destination-branch").locator("option").count()) > 1, 30);
await T(page, "sbk-destination-branch").selectOption({ index: 1 });
await page.locator("#sbk-payment-condition").selectOption({ index: 1 });
await page.locator("#sbk-qty-type").selectOption({ index: 1 });
await T(page, "sbk-advance-pct").fill("10");
await settle(page, 800);
await T(page, "sbk-next").click();
const missing = await T(page, "sbk-step3-missing").innerText().catch(() => "");
check("ui", "[step 3→4] Next saves and opens Reports", await waitFor(async () => T(page, "sbk-step-4").isVisible(), 90), missing.replace(/\s+/g, " ").slice(0, 160));

// reports
await page.getByLabel("Loading Report").fill("E2E loading report: 2 lots loaded at Jebel Ali.");
await page.getByLabel("Payment Report").fill("E2E payment report: 10% advance, balance on BL.");
await page.getByLabel("Goods Report").fill("E2E goods report: quality checked.");
await page.locator("#sbk-notify-name").fill("E2E Notify Party");
await page.locator("#sbk-notify-report").fill("E2E notify party report.");
await T(page, "sbk-final-booking-report").locator("textarea").fill("E2E final booking report.");
await T(page, "sbk-next").click();
check("ui", "[step 4→5] Next saves and opens Verify", await waitFor(async () => T(page, "sbk-step-5").isVisible(), 90));

// resume: reload by order number → lands on the first incomplete step (5)
await page.goto(`${BASE}/dashboard/sales/new-sales-booking-order?salesOrderNo=${encodeURIComponent(orderNo)}`, { waitUntil: "domcontentloaded", timeout: 180000 });
check("ui", "[resume] reopening the draft lands on Step 5 with every step saved", await waitFor(async () => T(page, "sbk-step-5").isVisible(), 90));
const [draft] = await sql`select id, ledger_posting_status, form_data->'savedBookingSteps' steps, form_data->'form'->>'loadingReport' lr, form_data->'form'->>'finalBookingReport' fr from sales_orders where sales_order_no = ${orderNo} and deleted_at is null`;
check("db", "the draft holds steps 1-4 and the reports", draft && [1, 2, 3, 4].every((n) => (draft.steps || []).includes(n)) && /E2E loading/.test(draft.lr || "") && /E2E final/.test(draft.fr || ""), JSON.stringify(draft?.steps));

// checklist gates transfer
check("ui", "[step 5] Transfer is disabled before the checklist is confirmed", await T(page, "sbk-confirm-transfer").isDisabled());
check("ui", "[step 5] DR/CR serials are empty before transfer (nothing invented)", (await T(page, "sbk-dr-serial").inputValue()) === "" && (await T(page, "sbk-cr-serial").inputValue()) === "");
for (const k of ["accounts", "goods", "currency", "shipping", "reports"]) {
  const box = T(page, `sbk-check-${k}`);
  if (await box.isDisabled()) check("ui", `[step 5] checklist item '${k}' is ready`, false, "disabled");
  else await box.check();
}
check("ui", "[step 5] Confirm & Transfer enables once every item is confirmed", await T(page, "sbk-confirm-transfer").isEnabled());
await T(page, "sbk-confirm-transfer").click();
check("ui", "[step 5] the transfer posts and the DR serial comes back from the DB", await waitFor(async () => (await T(page, "sbk-dr-serial").inputValue()) !== "", 120), page.dialogs.slice(-1)[0] || "");
await settle(page, 2000);

const uiRows = await T(page, "sbk-roznamcha-row").evaluateAll((rows) => rows.map((r) => ({ side: r.getAttribute("data-side"), text: r.innerText.replace(/\s+/g, " ") })));
const uiDr = await T(page, "sbk-dr-serial").inputValue();
const uiCr = await T(page, "sbk-cr-serial").inputValue();

// ── DB truth ──
const [order] = await sql`select id, ledger_posting_status, form_data from sales_orders where sales_order_no = ${orderNo} and deleted_at is null`;
const fd = order.form_data || {};
const rzId = fd.form?.lastPaymentTrace?.roznamchaEntryId || fd.transferTrace?.roznamchaEntryId || fd.workflow?.lastRoznamchaEntryId || fd.form?.transferTrace?.roznamchaEntryId;
check("db", "the booking is posted", ["posted", "transferred"].includes(order.ledger_posting_status), order.ledger_posting_status);
const lines = rzId ? await sql`select l.debit, l.credit, l.currency, l.entry_serial_number, a.code from roznamcha_lines l left join ledgers lg on lg.id = l.ledger_id left join enterprise_accounts a on a.id = coalesce(l.enterprise_account_id, lg.enterprise_account_id) where l.roznamcha_entry_id = ${rzId}::uuid order by l.debit desc` : [];
const dr = lines.find((l) => Number(l.debit) > 0), cr = lines.find((l) => Number(l.credit) > 0);
check("db", "the Roznamcha entry has a real DR line on the customer and a CR line on the sales account", dr?.code === CUSTOMER && cr?.code === SALES, lines.map((l) => `${l.code} ${l.debit}/${l.credit} ${l.currency}`).join(" | "));
check("db", "DR = CR", dr && cr && Math.abs(Number(dr.debit) - Number(cr.credit)) < 0.005, `${dr?.debit} / ${cr?.credit}`);
check("ui", "[step 5] the DR/CR serial boxes equal the DB line serials", uiDr === String(dr?.entry_serial_number ?? "") && uiCr === String(cr?.entry_serial_number ?? ""), `${uiDr}/${uiCr} vs ${dr?.entry_serial_number}/${cr?.entry_serial_number}`);
check("ui", "[step 5] the Roznamcha table shows the DB DR then CR rows", uiRows.length === 2 && uiRows[0].side === "debit" && uiRows[1].side === "credit" && uiRows[0].text.includes(CUSTOMER) && uiRows[1].text.includes(SALES), JSON.stringify(uiRows).slice(0, 200));
check("ui", "[step 5] every transfer button is disabled after posting", (await T(page, "sbk-transfer").isDisabled()) && (await T(page, "sbk-confirm-transfer").isDisabled()) && (await T(page, "sbk-approve-transfer").isDisabled()));
const posted = ["posted", "transferred"].includes(order.ledger_posting_status);
const again = !posted ? { status: 0, code: "FIRST_TRANSFER_DID_NOT_POST" } : await api("POST", `/api/erp/sales/orders/${order.id}/transfer`, { transferRegister: true, idempotencyKey: `e2e-second-${Date.now()}` });
check("server", "a second transfer is refused (409)", again.status === 409 && /ALREADY/.test(again.code || ""), `${again.status} ${again.code}`);
const [{ n }] = rzId ? await sql`select count(*)::int n from roznamcha_entries where source_module = 'sales' and id = ${rzId}::uuid` : [{ n: 0 }];
check("db", "exactly one Roznamcha entry for this booking", n === 1, String(n));
check("ui", "no page errors during the run", page.errs.length === 0, page.errs.join(" | "));
await ctx.close();

// ── 2. screenshots of all 5 steps, each language × width ──
const stepTabs = [[1, "booking"], [2, "goods"], [3, "shipping"], [4, "reports_tab"], [5, "report"]];
for (const lang of LANGS) for (const width of WIDTHS) {
  const { ctx: c2, page: p2 } = await openPage(lang, width);
  await p2.goto(`${BASE}/dashboard/sales/new-sales-booking-order?salesOrderNo=${encodeURIComponent(orderNo)}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await waitFor(async () => T(p2, "sales-booking-5step").isVisible(), 90);
  for (const [n] of stepTabs) {
    const pill = p2.locator(`[data-testid="sbk-pill-${n}"]`);
    if (await pill.count()) await pill.click().catch(() => {});
    await waitFor(async () => T(p2, `sbk-step-${n}`).isVisible(), 30);
    // wait for the account cards (and the posted rows on step 5) before the picture is taken
    await waitFor(async () => (await T(p2, "sbk-card-sales").innerText()).includes(companyOf[SALES] || ""), 60);
    if (n === 5) check("ui", `[${lang} ${width}] the posted DR/CR rows show after reopening`, await waitFor(async () => (await T(p2, "sbk-roznamcha-row").count()) === 2 && (await T(p2, "sbk-dr-serial").inputValue()) !== "", 60));
    await settle(p2, 1500);
    await p2.screenshot({ path: `${OUT}/step${n}-${lang}-${width}.png`, fullPage: true }).catch(() => {});
  }
  const dir = await p2.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction);
  if (lang === "ur") check("ui", `[${lang} ${width}] the page is right-to-left`, dir === "rtl", dir);
  const oldBlock = await p2.evaluate(() => /Final Review & Approval|333 1234567/i.test(document.body.innerText));
  check("ui", `[${lang} ${width}] the old review block is gone`, !oldBlock);
  const pending = await p2.evaluate(() => /translation pending/i.test(document.body.innerText));
  check("ui", `[${lang} ${width}] no "translation pending" text`, !pending);
  check("ui", `[${lang} ${width}] no page errors`, p2.errs.length === 0, p2.errs.join(" | "));
  await c2.close();
}

await browser.close();
await removeFixture();
await sql.end();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ orderNo, results }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed · booking ${orderNo}`);
process.exit(failed.length ? 1 : 0);
