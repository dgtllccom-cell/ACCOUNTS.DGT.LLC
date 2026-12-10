/**
 * DEV only — every static dashboard route, every screen width, every language: is anything wider than the screen?
 *
 *   BASE=http://localhost:3560 OUT=D:/dgt-tmp/resp-crawl LANGS=en,ur WIDTHS=360,390,... CONC=4 [ROUTES=a,b] [SHOTS=1]
 *   node scripts/dev/responsive-all-screens-crawl.mjs
 *
 * Each route is loaded ONCE per language and then measured at every width by resizing the viewport (CSS + matchMedia
 * listeners react exactly as on a real device of that width; that keeps ~400 routes × 12 widths affordable).
 * Per (route, lang, width) it records:
 *   docOverflow  — document.scrollWidth − innerWidth (page-level sideways scroll; must be 0)
 *   clipped      — visible elements whose box runs past the screen edge and that are NOT inside an inner scroller
 *                  (body/main hide overflow-x, so these are "cut off" content; must be empty)
 *   scrollers    — inner horizontal scrollers that actually scroll (allowed, but listed)
 *   fill         — widest content block ÷ main width (low on a 2560/3840 screen = wasted space)
 * Writes OUT/results.jsonl + OUT/summary.json; with SHOTS=1 also screenshots SHOT_ROUTES at every width.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3560";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const OUT = process.env.OUT || ".ui-out/responsive-all"; fs.mkdirSync(OUT, { recursive: true });
const LANGS = (process.env.LANGS || "en,ur,ar,fa,ps").split(",");
const WIDTHS = (process.env.WIDTHS || "360,390,402,430,768,820,1024,1280,1440,1920,2560,3840").split(",").map(Number);
const CONC = Number(process.env.CONC || 4);
const ROUTES = process.env.ROUTES
  ? process.env.ROUTES.split(",")
  : fs.readFileSync(process.env.ROUTES_FILE || path.join(OUT, "routes.txt"), "utf8").split(/\r?\n/).filter(Boolean);
const SHOTS = process.env.SHOTS === "1";
const FULL_AT = new Set((process.env.FULL_AT || "360,768,1280,3840").split(",").map(Number));
const SHOT_ROUTES = new Set((process.env.SHOT_ROUTES || "dashboard,dashboard/accounts,dashboard/roznamcha/cash-entry,dashboard/purchase/local-purchase-journal-report,dashboard/sales/sales-order,dashboard/reports,dashboard/stock").split(","));

const r = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const token = r.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.startsWith("erp_session=")).slice(12);
const host = new URL(BASE).hostname;

const out = fs.createWriteStream(path.join(OUT, "results.jsonl"), { flags: process.env.APPEND === "1" ? "a" : "w" });
const browser = await chromium.launch();

function measure(full) {
  const W = innerWidth;
  const main = document.querySelector("main[data-erp-content]");
  const desc = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += "#" + el.id;
    const data = Array.from(el.attributes).filter((a) => a.name.startsWith("data-") && !/^data-(label|state|radix|slot|card-ready|orientation|side|align)/.test(a.name)).map((a) => `[${a.name}]`).slice(0, 2).join("");
    const cls = (typeof el.className === "string" ? el.className : "").split(/\s+/).filter(Boolean).slice(0, 4).join(".");
    return s + data + (cls ? "." + cls : "");
  };
  const scrollerCache = new Map();
  const isScroller = (el) => {
    if (scrollerCache.has(el)) return scrollerCache.get(el);
    const cs = getComputedStyle(el);
    const v = (cs.overflowX === "auto" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1;
    scrollerCache.set(el, v); return v;
  };
  const clipped = []; const scrollers = [];
  // main hides sideways overflow, so when it does not overflow nothing inside it can be cut off at the screen edge;
  // the per-element walk is then only needed to list inner scrollers (done at a few widths to keep the crawl fast)
  const mainOver = main ? main.scrollWidth > main.clientWidth + 1 : false;
  const all = main && (mainOver || full) ? main.querySelectorAll("*") : [];
  let widest = 0;
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
    if (el.closest("details:not([open])") && !el.closest("summary")) continue; // body of a closed <details> is not shown
    if (isScroller(el)) { if (scrollers.length < 40) scrollers.push({ el: desc(el), sw: el.scrollWidth, cw: el.clientWidth }); }
    const rc = el.getBoundingClientRect();
    if (rc.width === 0 || rc.height === 0) continue;
    if (el.parentElement === main || el.parentElement?.parentElement === main) widest = Math.max(widest, rc.width);
    if (rc.right > W + 1 || rc.left < -1) {
      // inside an inner scroller / clipped-hidden ancestor that is itself inside the screen → fine
      let a = el.parentElement, inside = false;
      while (a && a !== main) {
        const acs = getComputedStyle(a);
        if (acs.overflowX !== "visible" && acs.overflowX !== "clip" || acs.position === "fixed") {
          const ar = a.getBoundingClientRect();
          if (ar.right <= W + 1 && ar.left >= -1) { inside = true; break; }
        }
        a = a.parentElement;
      }
      if (!inside && el.parentElement && clipped.length < 400) clipped.push({ el: desc(el), l: Math.round(rc.left), r: Math.round(rc.right) });
    }
  }
  // keep only the outermost clipped elements
  const outer = clipped.filter((c, i) => i === 0 || !clipped.slice(0, i).some((p) => p.l <= c.l && p.r >= c.r && p.el !== c.el)).slice(0, 8);
  // fixed overlays (bottom nav, toasts) poking past the edge
  const fixedOver = Array.from(document.querySelectorAll("body *")).filter((el) => { const cs = getComputedStyle(el); if (cs.position !== "fixed" || cs.display === "none" || cs.visibility === "hidden") return false; const rc = el.getBoundingClientRect(); return rc.width > 0 && rc.height > 0 && (rc.right > W + 1 || rc.left < -1) && rc.left < W && rc.right > 0; }).slice(0, 4).map((el) => desc(el));
  const mw = main ? main.clientWidth : 0;
  return {
    docOverflow: Math.max(0, document.documentElement.scrollWidth - W),
    mainClip: main ? Math.max(0, main.scrollWidth - main.clientWidth) : -1,
    clippedCount: clipped.length, clipped: outer, fixedOver,
    scrollerCount: scrollers.length, scrollers: scrollers.slice(0, 8),
    fill: mw && widest ? Math.round((widest / mw) * 100) / 100 : null, mainW: mw,
    fitFixes: main ? main.querySelectorAll("[data-fit-wrap],[data-fit-cap],[data-fit-scroll],[data-fit-break]").length : 0,
    viewMode: main?.getAttribute("data-view-mode") || "",
  };
}

async function crawl(ctx, lang, route) {
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(String(e).slice(0, 160)));
  const rows = [];
  try {
    await p.setViewportSize({ width: WIDTHS[0], height: 900 });
    await p.goto(`${BASE}/${route}`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await p.waitForFunction(() => !document.querySelector(".animate-spin") && document.body.innerText.length > 150, null, { timeout: 45000 }).catch(() => {});
    // the shared frame scripts (card view, fit-to-screen guard) must have hydrated before anything is measured
    await p.waitForFunction(() => document.querySelector("main[data-erp-content][data-view-mode]"), null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1200);
    const finalPath = new URL(p.url()).pathname;
    const boundary = await p.evaluate(() => /Something went wrong|Application error|This page could not be found/i.test(document.body.innerText));
    for (const w of WIDTHS) {
      await p.setViewportSize({ width: w, height: w >= 2560 ? 1440 : w >= 1280 ? 900 : w >= 768 ? 1024 : 844 });
      await p.waitForTimeout(w === WIDTHS[0] ? 300 : 650);
      // the shared card/table switch reacts to the width after a short debounce: measure the settled state
      await p.waitForFunction((narrow) => { const m = document.querySelector("main[data-erp-content]"); return !m || m.getAttribute("data-view-mode") === (narrow ? "grid" : "list"); }, w < 768, { timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(150);
      const m = await p.evaluate(measure, FULL_AT.has(w));
      const row = { route, lang, w, finalPath, boundary, errs: errs.length, ...m };
      rows.push(row); out.write(JSON.stringify(row) + "\n");
      if (SHOTS && SHOT_ROUTES.has(route)) {
        const dir = path.join(OUT, "shots", lang); fs.mkdirSync(dir, { recursive: true });
        await p.screenshot({ path: path.join(dir, `${route.replace(/\W+/g, "_")}-${w}.png`) }).catch(() => {});
      }
    }
  } catch (e) {
    const row = { route, lang, w: 0, fatal: String(e).slice(0, 160) }; rows.push(row); out.write(JSON.stringify(row) + "\n");
  }
  await p.close();
  const bad = rows.filter((x) => x.docOverflow > 1 || x.clippedCount > 0);
  console.log(`${lang} ${route} ${bad.length ? "BAD@" + bad.map((x) => x.w).join(",") : "ok"}`);
  return rows;
}

const all = [];
for (const lang of LANGS) {
  const ctx = await browser.newContext({ viewport: { width: WIDTHS[0], height: 900 } });
  await ctx.addCookies([{ name: "erp_session", value: token, domain: host, path: "/" }, { name: "erp_lang", value: lang, domain: host, path: "/" }]);
  await ctx.addInitScript((l) => { try { localStorage.setItem("erp_lang", l); localStorage.setItem("erp_app_install_dismissed", "1"); } catch {} }, lang);
  const queue = [...ROUTES];
  await Promise.all(Array.from({ length: CONC }, async () => { while (queue.length) { const route = queue.shift(); all.push(...await crawl(ctx, lang, route)); } }));
  await ctx.close();
}
await browser.close();
out.end();

const bad = all.filter((x) => x.fatal || x.docOverflow > 1 || x.clippedCount > 0);
const summary = {
  base: BASE, langs: LANGS, widths: WIDTHS, routes: ROUTES.length, measurements: all.length,
  docOverflow: all.filter((x) => x.docOverflow > 1).length,
  clipped: all.filter((x) => x.clippedCount > 0).length,
  fatal: all.filter((x) => x.fatal).length,
  badByRoute: Object.entries(bad.reduce((m, x) => { (m[x.route] ||= []).push(`${x.lang}@${x.w}${x.fatal ? "!" : ""}`); return m; }, {})),
  guardFixed: Object.entries(all.filter((x) => x.fitFixes > 0).reduce((m, x) => { (m[x.route] ||= []).push(`${x.lang}@${x.w}:${x.fitFixes}`); return m; }, {})),
  lowFillAt3840: all.filter((x) => x.w === 3840 && x.fill && x.fill < 0.7).map((x) => `${x.lang} ${x.route} ${x.fill}`),
};
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, badByRoute: summary.badByRoute.length, lowFillAt3840: summary.lowFillAt3840.length }));
