// Usage: BASE=http://localhost:<port> node scripts/dev/local-sales-register-e2e.mjs [outDir]
// DEV-only check of /dashboard/sales/local-sales: register first, + New top-right opening the Local Sales form,
// Export menu (Print, PDF, Excel, CSV), five languages and phone width. Read-only: nothing is saved.
import { chromium } from "playwright";
import fs from "node:fs";
import ExcelJS from "exceljs";
import { BASE, devSession } from "./expense-framework-lib.mjs";

const OUT = process.argv[2] || "D:/dgt-tmp/ls-shots";
fs.mkdirSync(OUT, { recursive: true });
const cookie = (await devSession("super_admin")).split(";")[0].split("=").slice(1).join("=");
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch();
async function open(lang = "en", viewport = { width: 1440, height: 1000 }) {
  const ctx = await b.newContext({ viewport, acceptDownloads: true });
  await ctx.addCookies([{ name: "erp_session", value: cookie, domain: "localhost", path: "/" }, { name: "erp_lang", value: lang, domain: "localhost", path: "/" }]);
  await ctx.addInitScript((l) => { try { localStorage.setItem("erp_lang", l); } catch {} }, lang);
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const writes = [];
  p.on("request", (r) => { const u = new URL(r.url()); if (["POST", "PATCH", "PUT", "DELETE"].includes(r.method()) && u.pathname.startsWith("/api/erp/") && !/presence|auth\//.test(u.pathname)) writes.push(r.method() + " " + u.pathname); });
  p.on("pageerror", (e) => console.log("  [pageerror]", String(e).slice(0, 160)));
  await p.goto(`${BASE}/dashboard/sales/local-sales`, { waitUntil: "domcontentloaded" });
  await p.getByTestId("new-sales-booking-btn").waitFor();
  await p.waitForFunction(() => !document.body.innerText.includes("Loading sales register"), null, { timeout: 60000 }).catch(() => {});
  await pause(2500);
  return { p, ctx, writes };
}
const recordCount = (p) => p.evaluate(() => {
  const m = [...document.querySelectorAll("span")].map((s) => s.textContent || "").find((t) => /^\d+\s/.test(t.trim()) && /Records|ریکارڈز|سجلات|رکورد|ریکارډونه/.test(t));
  return m ? Number(m.trim().split(/\s/)[0]) : -1;
});

// ---- English desktop: register, + New, exports
{
  const { p, ctx, writes } = await open("en");
  check("page opens on the register (not the form)", await p.getByText("LOCAL SALES LIST (ALL COUNTRIES)").isVisible() && !(await p.getByTestId("local-sales-new-form").count()));
  const n = await recordCount(p);
  const rows = await p.locator("table.min-w-full tbody tr").count();
  check("register lists previous local-sale bills", n > 0 && rows > 0, `${n} records, ${rows} rows on this page`);
  const box = await p.getByTestId("new-sales-booking-btn").boundingBox();
  check("+ New is at the top right", box && box.x > 1440 * 0.7 && box.y < 260, JSON.stringify(box));
  await p.screenshot({ path: `${OUT}/en-register.png`, fullPage: true });

  await p.getByTestId("register-export-btn").click();
  const items = await p.locator('[data-testid^="register-export-"][role="menuitem"]').allInnerTexts();
  check("Export menu: Print, PDF, Excel, CSV", items.length === 4, items.join(" | "));
  await p.screenshot({ path: `${OUT}/en-export-menu.png` });

  const [xl] = await Promise.all([p.waitForEvent("download"), p.getByTestId("register-export-excel").click()]);
  const xlPath = `${OUT}/${xl.suggestedFilename()}`; await xl.saveAs(xlPath);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(xlPath);
  const ws = wb.worksheets[0]; let dataRows = 0;
  ws.eachRow((row, i) => { if (i > 2 && /^\d+$/.test(String(row.getCell(1).value ?? ""))) dataRows++; });
  check("Excel downloads a real .xlsx with every record", xl.suggestedFilename().endsWith(".xlsx") && dataRows === n, `${xl.suggestedFilename()}: ${dataRows} data rows`);

  await p.getByTestId("register-export-btn").click();
  const [csv] = await Promise.all([p.waitForEvent("download"), p.getByTestId("register-export-csv").click()]);
  const csvPath = `${OUT}/${csv.suggestedFilename()}`; await csv.saveAs(csvPath);
  const csvLines = fs.readFileSync(csvPath, "utf8").split(/\r\n/).length - 1;
  check("CSV download has every record", csv.suggestedFilename().endsWith(".csv") && csvLines === n, `${csvLines} rows`);

  for (const kind of ["print", "pdf"]) {
    await p.getByTestId("register-export-btn").click();
    await p.getByTestId(`register-export-${kind}`).click();
    await p.waitForFunction(() => [...document.querySelectorAll("iframe")].some((f) => (f.contentDocument?.body?.innerText || "").includes("Local Sales")), null, { timeout: 30000 });
    const info = await p.evaluate(() => {
      const f = [...document.querySelectorAll("iframe")].find((x) => (x.contentDocument?.body?.innerText || "").includes("Local Sales"));
      const d = f.contentDocument; return { rows: d.querySelectorAll("tbody tr").length, hasTitle: d.body.innerText.includes("Local Sales (Global & Country Wise)") };
    });
    check(`${kind === "pdf" ? "PDF" : "Print"} opens the A4 register preview with all records`, info.hasTitle && info.rows >= n, `${info.rows} table rows`);
    await p.screenshot({ path: `${OUT}/en-${kind}-preview.png` });
    await p.locator('div.fixed.inset-0 button[title="Close"]').first().click();
    await p.waitForFunction(() => ![...document.querySelectorAll("iframe")].some((f) => f.title === "PDF Preview"), null, { timeout: 15000 });
  }

  await p.getByTestId("new-sales-booking-btn").click();
  await p.getByTestId("local-sales-new-form").waitFor();
  check("+ New opens the dedicated Local Sales form", p.url().includes("/dashboard/sales/local-sales?mode=new"), p.url());
  await pause(2500);
  await p.screenshot({ path: `${OUT}/en-new-form.png`, fullPage: true });
  await p.getByRole("button", { name: /Back to Register/ }).first().click();
  await p.getByText("LOCAL SALES LIST (ALL COUNTRIES)").waitFor();
  check("Back to Register returns to the register", p.url().endsWith("/dashboard/sales/local-sales"), p.url());
  check("nothing was saved during the check", writes.length === 0, writes.join(", ") || "no writes");
  await ctx.close();
}

// ---- other languages + phone
for (const [lang, viewport, tag] of [["ur", { width: 1440, height: 1000 }, "desktop"], ["ar", { width: 1440, height: 1000 }, "desktop"], ["fa", { width: 1440, height: 1000 }, "desktop"], ["ps", { width: 1440, height: 1000 }, "desktop"], ["en", { width: 430, height: 932 }, "iphone"], ["ur", { width: 430, height: 932 }, "iphone"]]) {
  const { p, ctx } = await open(lang, viewport);
  const info = await p.evaluate(() => {
    const root = document.querySelector('[data-page-chrome="true"]');
    const latin = new Set();
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const el = w.currentNode.parentElement; if (!el || el.closest("tbody, option") || !el.getClientRects().length) continue; const t = w.currentNode.textContent.trim(); if (/[A-Za-z]{3,}/.test(t)) latin.add(t.slice(0, 50)); }
    return { dir: getComputedStyle(root).direction, latin: [...latin], overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  if (lang !== "en") console.log(`  [${lang}] Latin text outside the table:`, info.latin.join(" | ") || "none");
  if (lang !== "en") check(`${lang} ${tag}: right-to-left`, info.dir === "rtl", info.dir);
  if (tag === "iphone") check(`${lang} iPhone: no sideways page scroll`, info.overflow <= 2, `${info.overflow}px`);
  await p.screenshot({ path: `${OUT}/${lang}-${tag}-register.png`, fullPage: tag === "desktop" });
  await ctx.close();
}
await b.close();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
