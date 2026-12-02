/**
 * DEV only — Local Purchase 4-step wizard: Credit / Advance / Final / Endorsed, each driven through the REAL routes.
 *   BASE=http://localhost:3520 node scripts/dev/local-purchase-wizard-e2e.mjs [--keep]
 * Per condition: Step 1 draft (no goods) → goods + reports saved on the same bill → accept (review) → transfer & post
 * → DB proof (status, serials, Roznamcha DR/CR lines) → posting-history matches the DB → a second post is refused.
 * Bills are soft-deleted at the end unless --keep (posted bills are kept: their Roznamcha entries are real).
 */
import fs from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";

const BASE = process.env.BASE || "http://localhost:3520";
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("DEV only");
const KEEP = process.argv.includes("--keep");
const env = {};
for (const f of [".env", ".env.local"]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const url = (process.env.DATABASE_URL || env.DATABASE_URL || "").replace(":6543/", ":5432/");
if (!url || url.includes("inmayhrxucimxqhgseqi") || !url.includes("csesvyxxjivnkkozgopt")) throw new Error("Refusing: not the DEV database");
const sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} });

let pass = 0, fail = 0;
const check = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, d ? "· " + String(d).slice(0, 260) : ""); };

const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: "super_admin" }) });
const cookie = r0.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => x.startsWith("erp_session="));
if (!cookie) throw new Error("dev-session failed " + r0.status);
const api = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, j, msg: j?.error?.message || j?.message || "" };
};

// A real DEV bill gives valid scope + ledgers; the test bills are created through the API, never cloned in SQL.
const [tpl] = await sql`
  select lp.* from local_purchases lp
  join enterprise_accounts dr on dr.code = lp.purchase_account_no and dr.deleted_at is null
  join enterprise_accounts cr on cr.code = lp.sales_account_no and cr.deleted_at is null
  where lp.deleted_at is null and lp.country_branch_id is not null and lp.purchase_account_no is not null and lp.sales_account_no is not null
  order by lp.created_at desc limit 1`;
if (!tpl) throw new Error("no usable DEV local purchase template");
console.log("template", tpl.id, tpl.purchase_account_no, "→", tpl.sales_account_no, tpl.purchase_currency);

const today = new Date().toISOString().slice(0, 10);
const later = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const TOTAL = 1250;
const CASES = [
  { cond: "Credit", mode: `Credit (Due: ${later})`, adv: 0, re: /^Credit \(Due: \d{4}-\d{2}-\d{2}\)$/ },
  { cond: "Advance", mode: `Advance (30% Paid: ${today}, Bal Due: ${later})`, adv: 30, re: /^Advance \(30% Paid: / },
  { cond: "Final", mode: `Final Payment (Bank Transfer on ${today})`, adv: 0, re: /^Final Payment \(Bank Transfer on / },
  { cond: "Endorsed", mode: `Endorsement (Ref: CHQ-E2E-${Date.now() % 100000}, By: E2E Endorser, 40% Endorsed: ${today}, Bal Due: ${later})`, adv: 40, re: /^Endorsement \(Ref: CHQ-E2E-/ },
];

const base = (c) => ({
  countryId: tpl.country_id, countryBranchId: tpl.country_branch_id, cityBranchId: tpl.city_branch_id || null,
  purchaseAccountNo: tpl.purchase_account_no, salesAccountNo: tpl.sales_account_no, brokerAccountNo: null,
  contractNo: `E2E-LPW-${c.cond.toUpperCase()}-${Date.now() % 100000}`, supplierName: tpl.supplier_name || "E2E Supplier",
  paymentMode: c.mode, shippingMode: "Loading by Truck", originCountryName: "Local",
  advancePercentage: 0, advanceAmount: 0, remainingBalance: 0,
  quantityName: "Bags", quantityKgs: 0, totalGrossWeight: 0, emptyKgs: 0, netWeight: 0, divideKgs: 0, numbers: 0,
  rateType: "per_kg", purchaseRate: 0, purchaseCurrency: tpl.purchase_currency || "USD", exchangeRate: Number(tpl.exchange_rate || 1),
  localCurrency: tpl.local_currency || "PKR", purchaseCost: 0, finalCost: 0, goodsName: "", lineItems: [],
  loadingDetails: { route: "Quetta → Chaman" }, remarks: "E2E wizard test — safe to ignore",
});
const line = { id: crypto.randomUUID(), goodsName: "E2E RICE", brand: "E2E", size: "25KG", quantityName: "Bags", quantityCount: 50, quantityKgs: 50, weightPerPkg: 25, totalGrossWeight: 1250, emptyKgs: 0, netWeight: 1250, purchaseRate: 1, priceType: "per_kg", purchaseCost: TOTAL, finalCost: TOTAL, applyTax: "No", taxPercentage: 0, taxAmount: 0 };

const created = [];
try {
  // Account card: company comes only from the account's own link (never the branch's company).
  for (const code of [tpl.purchase_account_no, tpl.sales_account_no]) {
    const ap = await api("GET", `/api/erp/purchases/local-purchase/account-profile?code=${encodeURIComponent(code)}&lang=en`);
    const [ea] = await sql`select company_id from enterprise_accounts where code = ${code} and deleted_at is null limit 1`;
    const [link] = await sql`select company_id from account_companies where account_id = (select id from enterprise_accounts where code = ${code} and deleted_at is null limit 1) order by created_at limit 1`.catch(() => []);
    const expected = ea?.company_id || link?.company_id || null;
    check(`account card ${code}: company is the account's own link (or none)`, ap.status === 200 && (ap.j?.data?.company?.id ?? null) === expected, `${ap.status} got ${ap.j?.data?.company?.id ?? null} expected ${expected}`);
  }

  for (const c of CASES) {
    console.log(`\n── ${c.cond} ──`);
    // Step 1: draft with no goods yet.
    const d1 = await api("POST", "/api/erp/purchases/local-purchase", base(c));
    const id = d1.j?.data?.purchase?.id || d1.j?.data?.id;
    check(`${c.cond}: Step 1 draft saves with no goods`, d1.status < 300 && id, `${d1.status} ${d1.msg}`);
    if (!id) continue;
    created.push(id);
    const zero = await api("POST", "/api/erp/purchases/local-purchase/accept", { purchaseId: id });
    check(`${c.cond}: a bill without goods cannot be transferred`, zero.status === 409, `${zero.status} ${zero.msg}`);

    // Step 2 + 3: goods and the four reports on the same bill.
    const adv = Math.round(TOTAL * c.adv) / 100;
    const reports = Object.fromEntries(["loading", "payment", "goods", "final"].map((k) => [k, { text: `${c.cond} ${k} report — E2E`, savedAt: new Date().toISOString(), savedBy: "E2E" }]));
    const d2 = await api("PATCH", `/api/erp/purchases/local-purchase/${id}`, {
      ...base(c), goodsName: line.goodsName, lineItems: [line], quantityKgs: 50, totalGrossWeight: 1250, netWeight: 1250, purchaseRate: 1,
      purchaseCost: TOTAL, finalCost: TOTAL, advancePercentage: c.adv, advanceAmount: adv, remainingBalance: c.adv ? TOTAL - adv : 0,
      truckNo: "E2E-123", driverName: "E2E Driver", loadingDate: today,
      loadingDetails: { route: "Quetta → Chaman", reports },
    });
    check(`${c.cond}: goods + reports saved on the same bill`, d2.status < 300, `${d2.status} ${d2.msg}`);
    const [row] = await sql`select status, payment_mode, final_cost::float fc, advance_amount::float aa, loading_details, line_items from local_purchases where id = ${id}`;
    check(`${c.cond}: stored payment condition text`, c.re.test(row.payment_mode), row.payment_mode);
    check(`${c.cond}: 4 reports persisted in loading_details`, ["loading", "payment", "goods", "final"].every((k) => row.loading_details?.reports?.[k]?.text?.includes(c.cond)) && row.loading_details?.route, JSON.stringify(row.loading_details).slice(0, 160));
    check(`${c.cond}: amounts (total ${TOTAL}, upfront ${adv})`, row.fc === TOTAL && row.aa === adv && row.line_items.length === 1, `${row.fc} / ${row.aa}`);

    // Step 4: Transfer for Review (accept) → serials, still unposted.
    const acc = await api("POST", "/api/erp/purchases/local-purchase/accept", { purchaseId: id });
    const [a] = await sql`select status, journal_serial_no, country_serial_no, branch_serial_no, debit_journal_serial, credit_journal_serial, roznamcha_entry_id from local_purchases where id = ${id}`;
    check(`${c.cond}: Transfer for Review → accepted, serials assigned, nothing posted`, acc.status < 300 && a.status === "accepted" && a.journal_serial_no && a.branch_serial_no && !a.roznamcha_entry_id, `${acc.status} ${acc.msg} ${a.status} ${a.journal_serial_no}`);
    const h1 = await api("GET", `/api/erp/purchases/local-purchase/${id}/posting-history?lang=en`);
    check(`${c.cond}: history shows Awaiting Posting`, h1.j?.data?.stage === "awaiting_posting", h1.j?.data?.stage);

    // Transfer & Post.
    const tr = await api("POST", "/api/erp/purchases/local-purchase/transfer", { purchaseId: id, reviewed: true });
    const [p] = await sql`select status, roznamcha_entry_id, transferred_at, super_admin_serial from local_purchases where id = ${id}`;
    check(`${c.cond}: Transfer & Post → posted with a Roznamcha entry`, tr.status < 300 && p.status === "posted" && p.roznamcha_entry_id && p.transferred_at, `${tr.status} ${tr.msg} ${p.status}`);
    if (!p.roznamcha_entry_id) continue;
    const lines = await sql`select entry_serial_number, debit::float d, credit::float cr from roznamcha_lines where roznamcha_entry_id = ${p.roznamcha_entry_id} order by debit desc`;
    const dr = lines.find((l) => l.d > 0), cr = lines.find((l) => l.cr > 0);
    check(`${c.cond}: DB DR/CR lines are real and balanced`, dr && cr && dr.entry_serial_number && cr.entry_serial_number && Math.abs(dr.d - cr.cr) < 0.01, `DR ${dr?.entry_serial_number} ${dr?.d} / CR ${cr?.entry_serial_number} ${cr?.cr}`);
    const h2 = await api("GET", `/api/erp/purchases/local-purchase/${id}/posting-history?lang=en`);
    const hz = h2.j?.data?.roznamcha;
    check(`${c.cond}: history = DB (Posted, same DR/CR serials, record link)`, h2.j?.data?.stage === "posted" && hz?.debitSerial === dr?.entry_serial_number && hz?.creditSerial === cr?.entry_serial_number && /\/dashboard\/roznamcha\/.+entryId=/.test(hz?.path || ""), JSON.stringify(hz).slice(0, 200));
    const again = await api("POST", "/api/erp/purchases/local-purchase/transfer", { purchaseId: id, reviewed: true });
    const [{ n }] = await sql`select count(*)::int n from roznamcha_entries where id in (select roznamcha_entry_id from local_purchases where id = ${id})`;
    check(`${c.cond}: second Transfer & Post refused, no duplicate`, again.status === 409 && n === 1, `${again.status} ${again.j?.error?.code || again.msg}`);
    console.log(`   DB: bill ${a.journal_serial_no} · DR ${dr?.entry_serial_number} · CR ${cr?.entry_serial_number} · roz ${p.roznamcha_entry_id}`);
  }
} catch (e) { fail++; console.log("FATAL", e?.stack || e); }
finally {
  fs.writeFileSync(".tmp/lpw-e2e-ids.json", JSON.stringify(created));
  if (!KEEP) {
    // Only never-posted test bills are removed; posted ones stay with their real Roznamcha entries.
    await sql`update local_purchases set deleted_at = now() where id = any(${created}::uuid[]) and roznamcha_entry_id is null`.catch(() => {});
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  await sql.end({ timeout: 5 });
  process.exit(fail ? 1 : 0);
}
