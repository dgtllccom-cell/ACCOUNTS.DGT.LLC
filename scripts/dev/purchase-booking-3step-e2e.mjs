// Usage: BASE=http://localhost:<port> node scripts/dev/purchase-booking-3step-e2e.mjs [outDir]
//   (optional BOOKING_ID + BOOKING_NO reuse an existing DEV test booking instead of creating one)
// DEV-only end-to-end check of the Purchase Booking 3-step redesign (Booking → Goods → Shipping & Payment).
// Creates ONE test booking on the DEV database through the real UI, saves each step, reopens it, switches every
// ship type and payment condition, and takes screenshots in five languages and on phone / tablet sizes.
// Never transfers / posts: no ledger, payment or stock entries.
import { chromium } from "playwright";
import fs from "node:fs";
import { BASE, devSession } from "./expense-framework-lib.mjs";

const OUT = process.argv[2] || ".tmp/purchase-booking-3step-e2e";
fs.mkdirSync(OUT, { recursive: true });
const SCOPE = { country: "935dd0b9-8228-43b3-b53d-c06e9ae2882f", main: "87c2e253-b6c1-482d-a808-272337f3ffda", city: "79b31aba-45f1-4aba-9068-fb3eb2102a81" };
const cookie = (await devSession("super_admin")).split(";")[0].split("=").slice(1).join("=");
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };

const b = await chromium.launch();
async function newPage(lang = "en", viewport = { width: 1440, height: 1000 }) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addCookies([
    { name: "erp_session", value: cookie, domain: "localhost", path: "/" },
    { name: "erp_lang", value: lang, domain: "localhost", path: "/" },
  ]);
  await ctx.addInitScript((l) => { try { localStorage.setItem("erp_lang", l); } catch {} }, lang);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => console.log("  [pageerror]", String(e).slice(0, 200)));
  return page;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
async function pickSearch(page, title, optionText) {
  await page.locator(`button[title="${title}"]`).first().click();
  const opt = optionText ? page.locator("[cmdk-item]:visible", { hasText: optionText }).first() : page.locator("[cmdk-item]:visible").first();
  await opt.click();
}
async function selectByLabelText(select, pattern) {
  const value = await select.evaluate((el, src) => {
    const re = new RegExp(src, "i");
    const o = [...el.options].find((x) => x.value && re.test(x.textContent || ""));
    return o ? o.value : null;
  }, pattern);
  if (!value) throw new Error(`no option ${pattern}`);
  await select.selectOption(value);
}
async function firstRealOption(select) {
  await pause(300);
  for (let i = 0; i < 40; i++) {
    const v = await select.evaluate((el) => [...el.options].find((o) => o.value)?.value || null);
    if (v) return select.selectOption(v);
    await pause(250);
  }
  throw new Error("select has no options");
}
async function pickRoute(p, testId, countryRe) {
  await p.keyboard.press("Escape");
  await pause(300);
  const trig = p.getByTestId(`${testId}-country`).locator("button").first();
  await trig.scrollIntoViewIfNeeded().catch(() => {});
    await trig.click();
  await p.locator("[cmdk-item]:visible", { hasText: countryRe }).first().click();
  await pause(1200);
  await p.getByTestId(`${testId}-location`).locator("button").first().click();
  const items = p.locator("[cmdk-item]:visible").filter({ hasNotText: /new|add/i });
  await items.first().waitFor();
  await items.first().click();
}
async function clickSave(p, testId) {
  const [resp] = await Promise.all([
    p.waitForResponse((r) => /\/api\/erp\/purchases\/orders(\/[0-9a-f-]{36})?$/.test(new URL(r.url()).pathname) && ["POST", "PATCH"].includes(r.request().method()), { timeout: 60000 }),
    p.getByTestId(testId).click(),
  ]);
  const j = await resp.json().catch(() => ({}));
  await pause(400);
  return j?.ok ? ((await p.getByTestId("pbk-save-message").textContent({ timeout: 3000 }).catch(() => "Draft saved (moved on)")) || "") : "SAVE FAILED " + JSON.stringify(j?.error || {}).slice(0, 200);
}
async function waitNotice(page, prev = "") {
  const loc = page.getByTestId("pbk-save-message");
  await page.waitForFunction((p) => { const el = document.querySelector('[data-testid="pbk-save-message"]'); return el && el.textContent && el.textContent !== p; }, prev, { timeout: 60000 });
  return (await loc.textContent()) || "";
}

// ---------------------------------------------------------------- 1. create through the three steps (EN, desktop)
let created = process.env.BOOKING_ID ? { id: process.env.BOOKING_ID, no: process.env.BOOKING_NO } : null;
let bookingNo = created?.no;
if (!created) {
const page = await newPage("en");
page.on("response", async (r) => {
  if (/\/api\/erp\/purchases\/orders(\/[0-9a-f-]{36})?$/.test(new URL(r.url()).pathname) && ["POST", "PATCH"].includes(r.request().method())) {
    const j = await r.json().catch(() => null);
    if (j?.data?.purchaseOrderId) created = { id: j.data.purchaseOrderId, no: j.data.purchaseOrderNo };
    if (!j?.ok) console.log("  [save error]", r.request().method(), JSON.stringify(j?.error || j).slice(0, 300));
  }
});
page.on("dialog", async (d) => {
  const m = d.message();
  if (d.type() === "prompt") {
    const v = /Container Name/i.test(m) ? "DGT-TEST CONTAINER A" : /Truck/i.test(m) ? "DGT-TEST TRUCK" : /Train/i.test(m) ? "DGT-TEST TRAIN" : /Plane/i.test(m) ? "DGT-TEST CARGO PLANE" : /Container Size/i.test(m) ? "45 FT HC" : "";
    await d.accept(v);
  } else if (d.type() === "confirm") await d.accept();
  else { console.log("  [alert]", m); await d.accept(); }
});
await page.goto(`${BASE}/dashboard/purchase/new-purchase-booking-order?mode=new`, { waitUntil: "domcontentloaded" });
const scopeHeading = page.getByRole("heading", { name: /Select Working Scope/i });
await scopeHeading.waitFor();
const modal = scopeHeading.locator("xpath=../..");
const combos = modal.getByRole("combobox");
await combos.nth(0).selectOption(SCOPE.country);
await firstRealOption(combos.nth(1)).catch(() => {});
await combos.nth(1).selectOption(SCOPE.main);
await pause(800);
for (let i = 0; i < 40 && (await combos.nth(2).evaluate((el) => el.options.length)) < 2; i++) await pause(250);
console.log("  city options:", (await combos.nth(2).evaluate((el) => [...el.options].map((o) => o.textContent.trim()))).join(" | "));
await selectByLabelText(combos.nth(2), "DEV Demo Dubai").catch(() => firstRealOption(combos.nth(2)));
await modal.getByRole("button", { name: /Confirm Scope/i }).click();
await page.getByTestId("pbk-payment-condition").waitFor();
check("stepper shows 5 steps", (await page.locator('nav button[data-testid^="pbk-step-"]').count()) === 5);

// Step 1
const accInputs = page.locator('input[placeholder*="Search Code"], input[placeholder*="("]').filter({ has: page.locator("xpath=.") });
const purchaseInput = page.locator("label", { hasText: "Purchase Account (DR)" }).locator("xpath=following-sibling::div//input").first();
const salesInput = page.locator("label", { hasText: "Sales Account (CR)" }).locator("xpath=following-sibling::div//input").first();
await purchaseInput.click();
await page.locator(".max-h-72 button").first().waitFor();
await page.locator(".max-h-72 button").nth(0).click();
await salesInput.click();
await page.locator(".max-h-72 button").first().waitFor();
await page.locator(".max-h-72 button").nth(1).click();
await page.locator("label", { hasText: "Contract No." }).locator("xpath=following-sibling::input").fill("DGT-TEST-PBK-" + Date.now().toString().slice(-6));
await page.getByTestId("pbk-payment-condition").selectOption("Credit");
await page.getByTestId("pbk-send-receive-term").selectOption("send_at_origin");
await pickSearch(page, "Select Country", /Pakistan/);
await page.getByTestId("pbk-ship-type").selectOption("By Sea");
check("By Sea shows container fields only", await page.getByTestId("pbk-transport-sea").isVisible() && !(await page.getByTestId("pbk-transport-road").count()));
await page.locator('button[title="Select Container Size"]').click();
const sizeOptions = await page.locator("[cmdk-item]:visible").allTextContents();
check("container sizes include the six standard sizes", ["20 FT Dry", "20 FT HC", "20 FT Reefer", "40 FT Dry", "40 FT HC", "40 FT Reefer"].every((s) => sizeOptions.some((o) => o.includes(s))), sizeOptions.join(" | "));
check("'New Container Size' is the last item inside the list", /New Container Size/.test(sizeOptions[sizeOptions.length - 1] || ""), sizeOptions[sizeOptions.length - 1]);
await page.locator("[cmdk-item]:visible", { hasText: "40 FT Dry" }).click();
await page.locator('button[title="Select Container Name"]').click();
const nameOptions = await page.locator("[cmdk-item]:visible").allTextContents();
check("'New Container Name' is inside the list", /New Container Name/.test(nameOptions[nameOptions.length - 1] || ""), nameOptions.join(" | "));
await page.locator("[cmdk-item]:visible", { hasText: /New Container Name/ }).click();
await pause(300);
await page.getByTestId("pbk-container-qty").fill("2");
await page.getByTestId("pbk-purchase-currency").selectOption("PKR");
await page.getByTestId("pbk-final-currency").selectOption("AED");
await page.getByTestId("pbk-exchange-rate").fill("77");
await page.getByTestId("pbk-fx-divide").click();
let notice = await clickSave(page, "pbk-step1-save");
check("Step 1 saves on its own (draft)", /Draft saved/.test(notice) && created?.id, notice);
bookingNo = created?.no;
check("booking number shown in title + Bill Details", (await page.getByTestId("pbk-title").textContent())?.includes(bookingNo) && (await page.getByTestId("pbk-bill-booking-no").textContent())?.includes(bookingNo), bookingNo);
check("Bill Details shows Credit / By Sea", (await page.getByTestId("pbk-bill-payment-condition").textContent()) === "Credit" && (await page.getByTestId("pbk-bill-ship-type").textContent()) === "By Sea");
await shot(page, "en-step1-booking");
await page.getByTestId("pbk-step1-next").click();
await page.getByTestId("pbk-origin").waitFor();

// Step 2
check("Net KGs field removed", !(await page.getByText("Net KGs (Weight)").count()));
async function fillGoods({ qtyNo, qtyKgs, emptyKgs, priceType, price }) {
  await selectByLabelText(page.getByTestId("pbk-origin"), "^Afghanistan$");
  await page.locator('button[title="Select Goods"]').click();
  await page.locator("[cmdk-item]:visible").first().click();
  await page.locator("label", { hasText: "Quantity No." }).locator("xpath=following-sibling::input").fill(String(qtyNo));
  await page.locator("label", { hasText: "Weight per Quantity (KG)" }).locator("xpath=following-sibling::input").fill(String(qtyKgs));
  await page.locator("label", { hasText: "Empty / Bardana Weight" }).locator("xpath=following-sibling::input").fill(String(emptyKgs));
  await page.getByTestId("pbk-price-type").selectOption(priceType);
  await page.locator("label", { hasText: "Price Rate" }).locator("xpath=following-sibling::input").fill(String(price));
}
await fillGoods({ qtyNo: 2160, qtyKgs: 50, emptyKgs: 0.1, priceType: "P/KGs", price: 137.5 });
check("live calculation preview (N.W 107,784)", (await page.getByTestId("pbk-line-preview").textContent())?.includes("107,784"), await page.getByTestId("pbk-line-preview").textContent());
await page.getByTestId("pbk-add-item").click();
await fillGoods({ qtyNo: 100, qtyKgs: 25, emptyKgs: 0.2, priceType: "P/MT", price: 50000 });
notice = await clickSave(page, "pbk-save-item");
check("Step 2 Save Item saves the list", /Draft saved/.test(notice), notice);
const rows = page.getByTestId("pbk-goods-row");
check("two goods lines in the table", (await rows.count()) === 2);
const row1 = (await rows.nth(0).locator("td").allTextContents()).map((s) => s.trim());
const row2 = (await rows.nth(1).locator("td").allTextContents()).map((s) => s.trim());
check("line 1: G.W 108,000 / E.W 216 / N.W 107,784 / MT 107.784 / PKR 14,820,300 / AED 192,471.43 / per bag 89.11",
  row1[3] === "108,000.00" && row1[4] === "216.00" && row1[5] === "107,784.00" && row1[6] === "107.784" && row1[9] === "14,820,300.00" && row1[11] === "192,471.43" && row1[12] === "89.11", row1.join(" | "));
check("line 2 per MT: N.W 2,480 / MT 2.48 / PKR 124,000 / AED 1,610.39", row2[5] === "2,480.00" && row2[6] === "2.48" && row2[7] === "Per MT" && row2[9] === "124,000.00" && row2[11] === "1,610.39", row2.join(" | "));
check("no totals row under the goods table", !(await page.getByTestId("pbk-goods-table").locator("tfoot").count()));
check("Goods Details totals", (await page.getByTestId("pbk-goods-total-qty").textContent())?.startsWith("2,260") && (await page.getByTestId("pbk-goods-total-nw").textContent()) === "110,264.00" && (await page.getByTestId("pbk-goods-total-mt").textContent()) === "110.264",
  [await page.getByTestId("pbk-goods-total-qty").textContent(), await page.getByTestId("pbk-goods-total-nw").textContent(), await page.getByTestId("pbk-goods-total-mt").textContent()].join(" / "));
check("Goods Details shows no money", !/PKR|AED/.test(await page.getByTestId("pbk-goods-card").textContent()));
check("Payment Details totals", (await page.getByTestId("pbk-pay-total-purchase").textContent()) === "14,944,300.00 PKR" && (await page.getByTestId("pbk-pay-total-final").textContent()) === "194,081.82 AED",
  (await page.getByTestId("pbk-pay-total-purchase").textContent()) + " / " + (await page.getByTestId("pbk-pay-total-final").textContent()));
await shot(page, "en-step2-goods");
await page.getByTestId("pbk-step2-next").click();
await page.getByTestId("pbk-payment-terms").waitFor();

// Step 3 (Credit)
check("Step 3 condition read-only = Credit, only due date", (await page.getByTestId("pbk-step3-condition").textContent()) === "Credit" && (await page.getByTestId("pbk-terms-credit").isVisible()) && !(await page.getByTestId("pbk-terms-advance").count()) && !(await page.locator("select", { has: page.locator('option[value="Credit"]') }).count()));
check("no shipping-type question in Step 3", !(await page.getByTestId("pbk-ship-type").count()));
await page.getByTestId("pbk-due-date").fill("2026-12-31");
await pickRoute(page, "purchase-booking-loading-route", /United Arab Emirates/);
await page.getByTestId("pbk-loading-date").fill("2026-12-05");
await pickRoute(page, "purchase-booking-receiving-route", /Pakistan/);
await page.getByTestId("pbk-receiving-date").fill("2026-12-20");
await page.keyboard.press("Escape");
notice = await clickSave(page, "pbk-step3-save");
check("Step 3 saves on its own", /Draft saved/.test(notice), notice);
check("Loading & Receiving card updates", /United Arab Emirates/.test(await page.getByTestId("pbk-loading-card").textContent()) && /DGT-TEST CONTAINER A/.test(await page.getByTestId("pbk-loading-card").textContent()));
check("Payment card: Credit due date only", /31-Dec-2026/.test(await page.getByTestId("pbk-pay-due-date").textContent()) && !(await page.getByTestId("pbk-pay-advance-pct").count()));
await shot(page, "en-step3-shipping-credit");
await clickSave(page, "pbk-step3-next");
await page.waitForFunction(() => document.querySelector('[data-testid="pbk-step-reports_tab"]')?.getAttribute("aria-current") === "step", null, { timeout: 30000 }).catch(() => {});
check("Next from Step 3 goes to Reports", (await page.getByTestId("pbk-step-reports_tab").getAttribute("aria-current")) === "step");
await page.context().close();
}

// ---------------------------------------------------------------- 2. reopen → restore, then switch modes / conditions
const openSaved = async (p) => {
  await p.goto(`${BASE}/dashboard/purchase/new-purchase-booking-order?id=${created.id}&purchaseOrderNo=${encodeURIComponent(bookingNo)}`, { waitUntil: "domcontentloaded" });
  await p.getByTestId("pbk-payment-condition").waitFor();
  await p.waitForFunction((no) => document.querySelector('[data-testid="pbk-title"]')?.textContent?.includes(no), bookingNo);
  await pause(1500);
};
const p2 = await newPage("en");
p2.on("dialog", async (d) => (d.type() === "prompt" ? d.accept(/Truck/i.test(d.message()) ? "DGT-TEST TRUCK" : /Train/i.test(d.message()) ? "DGT-TEST TRAIN" : "DGT-TEST CARGO PLANE") : d.accept()));
await openSaved(p2);
check("draft restore: Step 1", (await p2.getByTestId("pbk-payment-condition").inputValue()) === "Credit" && (await p2.getByTestId("pbk-exchange-rate").inputValue()) === "77" && (await p2.getByTestId("pbk-container-qty").inputValue()) === "2" && (await p2.getByTestId("pbk-fx-divide").getAttribute("aria-checked")) === "true");
check("draft restore: goods lines", (await p2.getByTestId("pbk-goods-row").count()) === 2);
check("draft restore: Step 3 data on card", /20-Dec-2026/.test(await p2.getByTestId("pbk-loading-card").textContent()));

async function saveStep1(p) { return clickSave(p, "pbk-step1-save"); }
// By Road + Advance
await p2.getByTestId("pbk-ship-type").selectOption("By Road");
await pause(800);
check("By Road shows truck fields only", await p2.getByTestId("pbk-transport-road").isVisible() && !(await p2.getByTestId("pbk-transport-sea").count()));
await p2.getByTestId("pbk-transport-road").locator("button").first().click();
await p2.locator("[cmdk-item]:visible", { hasText: /New Truck Name/ }).click();
await p2.getByTestId("pbk-truck-qty").fill("3");
await p2.getByTestId("pbk-payment-condition").selectOption("Advance Payment");
check("By Road + Advance saved", /Draft saved/.test(await saveStep1(p2)));
await p2.getByTestId("pbk-step-shipping").click();
await p2.getByTestId("pbk-terms-advance").waitFor();
check("Advance shows % + advance date + remaining date, no endorse", (await p2.getByTestId("pbk-advance-percent").isVisible()) && (await p2.getByTestId("pbk-advance-date").isVisible()) && (await p2.getByTestId("pbk-remaining-date").isVisible()) && !(await p2.getByTestId("pbk-endorse-date").count()));
await p2.getByTestId("pbk-advance-percent").fill("30");
await p2.getByTestId("pbk-advance-date").fill("2026-12-03");
await p2.getByTestId("pbk-remaining-date").fill("2026-12-28");
check("advance amounts in both currencies", /4,483,290\.00 PKR/.test(await p2.getByTestId("pbk-advance-amounts").textContent()) && /58,224\.55 AED/.test(await p2.getByTestId("pbk-advance-amounts").textContent()), await p2.getByTestId("pbk-advance-amounts").textContent());
check("Advance Step 3 saved", /Draft saved/.test(await clickSave(p2, "pbk-step3-save")));
check("Payment card: Advance rows", (await p2.getByTestId("pbk-pay-advance-pct").textContent()) === "30%" && (await p2.getByTestId("pbk-pay-advance-final").textContent()) === "58,224.55 AED" && (await p2.getByTestId("pbk-pay-remaining").textContent()) === "135,857.27 AED");
check("Goods Details: truck quantity", /Total Truck Qty/.test(await p2.getByTestId("pbk-goods-card").textContent()));
await shot(p2, "en-step3-advance-road");

// By Train + Endorse
await p2.getByTestId("pbk-step-booking").click();
await p2.getByTestId("pbk-ship-type").selectOption("By Train");
check("By Train shows optional train name only", await p2.getByTestId("pbk-transport-train").isVisible() && !(await p2.getByTestId("pbk-transport-road").count()));
await p2.getByTestId("pbk-payment-condition").selectOption("Endorsement");
check("By Train (no name) + Endorse saved", /Draft saved/.test(await saveStep1(p2)));
await p2.getByTestId("pbk-step-shipping").click();
await p2.getByTestId("pbk-terms-endorse").waitFor();
check("Endorse shows endorse + remaining date, no advance", (await p2.getByTestId("pbk-endorse-date").isVisible()) && !(await p2.getByTestId("pbk-advance-percent").count()));
await p2.getByTestId("pbk-endorse-date").fill("2026-12-10");
check("Endorse Step 3 saved", /Draft saved/.test(await clickSave(p2, "pbk-step3-save")));
check("Step 3 shows 'Endorse'", (await p2.getByTestId("pbk-step3-condition").textContent()) === "Endorse");
await shot(p2, "en-step3-endorse-train");

// By Air + Credit
await p2.getByTestId("pbk-step-booking").click();
await p2.getByTestId("pbk-ship-type").selectOption("By Air");
check("By Air shows cargo plane name only", await p2.getByTestId("pbk-transport-air").isVisible());
await p2.getByTestId("pbk-transport-air").locator("button").first().click();
await p2.locator("[cmdk-item]:visible", { hasText: /New Cargo Plane Name/ }).click();
await p2.getByTestId("pbk-payment-condition").selectOption("Credit");
check("By Air + Credit saved", /Draft saved/.test(await saveStep1(p2)));
check("Loading card shows cargo plane", /DGT-TEST CARGO PLANE/.test(await p2.getByTestId("pbk-loading-card").textContent()));
// back to By Sea for the language screenshots
await p2.getByTestId("pbk-ship-type").selectOption("By Sea");
check("back to By Sea + Credit saved", /Draft saved/.test(await saveStep1(p2)));
await p2.context().close();

// ---------------------------------------------------------------- 3. five languages + RTL, every step
for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
  const p = await newPage(lang);
  p.on("dialog", (d) => d.accept());
  await openSaved(p);
  for (const step of ["booking", "goods", "shipping"]) {
    await p.getByTestId(`pbk-step-${step}`).click();
    await pause(1200);
    const info = await p.evaluate(() => {
      const root = document.querySelector('[data-testid="pbk-step-panels"]');
      const out = new Set();
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const t = w.currentNode.textContent.trim(); if (/[A-Za-z]{2,}/.test(t)) out.add(t.slice(0, 60)); }
      return { dir: getComputedStyle(root).direction, latin: [...out] };
    });
    if (step === "booking") console.log(`  [${lang}] latin text in panels:`, info.latin.join(" | "));
    check(`${lang} ${step}: direction`, info.dir === (lang === "en" ? "ltr" : "rtl"), info.dir);
    await shot(p, `${lang}-step-${step}`);
  }
  await p.context().close();
}

// ---------------------------------------------------------------- 4. phones / tablet
for (const [name, viewport, lang] of [["iphone-pro-max", { width: 430, height: 932 }, "en"], ["samsung", { width: 412, height: 915 }, "ur"], ["ipad", { width: 820, height: 1180 }, "en"]]) {
  const p = await newPage(lang, viewport);
  await openSaved(p);
  for (const step of ["booking", "goods", "shipping"]) {
    await p.getByTestId(`pbk-step-${step}`).click();
    await pause(1000);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`${name} ${step}: no page-level sideways scroll`, overflow <= 2, `overflow ${overflow}px`);
    await shot(p, `${name}-${lang}-step-${step}`);
  }
  await p.context().close();
}

await b.close();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ booking: created, results }, null, 1));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed; booking ${bookingNo} (${created?.id})`);
process.exit(failed.length ? 1 : 0);
