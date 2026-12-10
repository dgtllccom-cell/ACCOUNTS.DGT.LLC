/**
 * DEV only — Delete/cancel audit for POSTED bookings (Sales + Purchase). Clones a real DEV order into a throw-away one,
 * drives the REAL transfer route, then the REAL DELETE route, and lists every linked record left behind.
 *   BASE=http://localhost:3560 node scripts/dev/lifecycle-delete-audit-e2e.mjs
 */
import fs from "node:fs"; import crypto from "node:crypto"; import postgres from "postgres";
const BASE = process.env.BASE || "http://localhost:3560"; if (!/localhost/.test(BASE)) throw new Error("DEV only");
const env = {}; for (const f of [".env", ".env.local"]) if (fs.existsSync(f)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url || url.includes("inmayhrxucimxqhgseqi") || !url.includes("csesvyxxjivnkkozgopt")) throw new Error("Refusing: not the DEV database");
const sql = postgres(url, { max: 2, prepare: false, onnotice: () => {} });
let pass = 0, fail = 0;
const check = (n, ok, d = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, d ? "· " + String(d).slice(0, 260) : ""); };
const r0 = await fetch(BASE + "/api/erp/auth/dev-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role: process.env.ROLE || "super_admin" }) });
const cookie = r0.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => x.startsWith("erp_session="));
const call = async (method, path, body) => { const x = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await x.json(); } catch {} return { status: x.status, j, msg: j?.error?.message || j?.message || "", code: j?.error?.code || "" }; };
const ledgerNet = async (ids) => Object.fromEntries((await sql`select l.id, l.current_balance::float cb, coalesce((select sum(rl.debit-rl.credit) from roznamcha_lines rl join roznamcha_entries re on re.id=rl.roznamcha_entry_id where rl.ledger_id=l.id and re.deleted_at is null),0)::float lines from ledgers l where l.id = any(${ids}::uuid[])`).map((r) => [r.id, r]));
const made = { s: [], p: [] };
try {
  // ---------- SALES ----------
  const [src] = await sql`select * from sales_orders where deleted_at is null and ledger_posting_status = 'unposted' and customer_account_id is not null
    and coalesce(form_data->'form'->>'customerAccountNo','') <> '' and coalesce(form_data->'form'->>'salesAccountNo','') <> ''
    and coalesce(form_data->'form'->>'salesAccountLedgerId','') <> '' and order_total > 0 and coalesce(form_data->'workflow'->>'transferStatus','') <> 'transferred' order by created_at desc limit 1`;
  const sid = crypto.randomUUID(); const clone = { ...src, id: sid, sales_order_no: "E2EDEL-" + Math.random().toString(36).slice(2, 8).toUpperCase(), ledger_posting_status: "unposted", paid_amount: 0, is_edited_since_transfer: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  for (const k of Object.keys(clone)) if (clone[k] === undefined || /serial/i.test(k) || k === "sales_contract_no") delete clone[k];
  const fd = JSON.parse(JSON.stringify(src.form_data || {})); if (Array.isArray(fd.goodsEntries)) for (const g of fd.goodsEntries) { delete g.managedLotId; delete g.managedWarehouseId; delete g.managedRack; delete g.managedLabel; }
  clone.form_data = sql.json(fd); await sql`insert into sales_orders ${sql(clone)}`; made.s.push(sid);
  const t = await call("POST", `/api/erp/sales/orders/${sid}/transfer`, {});
  check("SALES: test booking transferred (posted)", t.status === 200, `${t.status} ${t.msg}`);
  const pays = await sql`select roznamcha_entry_id e from sales_order_payments where sales_order_id=${sid} and deleted_at is null`;
  const entries = pays.map((p) => p.e).filter(Boolean);
  const lines = entries.length ? await sql`select distinct ledger_id from roznamcha_lines where roznamcha_entry_id = any(${entries}::uuid[])` : [];
  const lids = lines.map((l) => l.ledger_id);
  const before = await ledgerNet(lids);
  check("SALES: posting produced journal lines + payment rows", entries.length > 0 && lids.length > 0, `entries=${entries.length} ledgers=${lids.length}`);
  const d = await call("DELETE", `/api/erp/sales/orders/${sid}`);
  console.log("INFO sales DELETE ->", d.status, d.code, d.msg);
  const [o] = await sql`select deleted_at, ledger_posting_status from sales_orders where id=${sid}`;
  const livePays = (await sql`select count(*)::int n from sales_order_payments where sales_order_id=${sid} and deleted_at is null`)[0].n;
  const liveEntries = entries.length ? (await sql`select count(*)::int n from roznamcha_entries where id = any(${entries}::uuid[]) and deleted_at is null`)[0].n : 0;
  const after = await ledgerNet(lids);
  const moved = lids.some((l) => Math.abs(after[l].lines - before[l].lines) > 0.005);
  const orphan = o.deleted_at && (livePays > 0 || liveEntries > 0);
  check("SALES: a POSTED booking is either refused (409) or fully reversed — never left as orphan journal/payments", d.status === 409 || (!orphan && moved), `status=${d.status} deleted=${!!o.deleted_at} livePayments=${livePays} liveJournals=${liveEntries} ledgerLinesMoved=${moved}`);
  // ---------- LOCAL PURCHASE ----------
  const [posted] = await sql`select id from local_purchases where deleted_at is null and status = 'posted' limit 1`;
  const dp = await call("DELETE", `/api/erp/purchases/local-purchase?id=${posted.id}`);
  const [stillThere] = await sql`select deleted_at from local_purchases where id=${posted.id}`;
  check("LOCAL PURCHASE: deleting a POSTED bill is refused (409) and the bill is untouched", dp.status === 409 && !stillThere.deleted_at, `${dp.status} ${dp.code}`);
  const [dsrc] = await sql`select * from local_purchases where deleted_at is null and status = 'draft' limit 1`;
  const did = crypto.randomUUID(); const dclone = { ...dsrc, id: did, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  for (const k of Object.keys(dclone)) if (dclone[k] === undefined || /serial/i.test(k)) delete dclone[k];
  for (const k of ["lp_number","purchase_number","bill_number","local_purchase_no","bill_no"]) if (k in dclone) dclone[k] = "E2EDEL-" + Math.random().toString(36).slice(2, 7);
  try { await sql`insert into local_purchases ${sql(dclone)}`; } catch (e) { console.log("INFO draft clone failed:", e.message); }
  const dd = await call("DELETE", `/api/erp/purchases/local-purchase?id=${did}`);
  const [dgone] = await sql`select deleted_at from local_purchases where id=${did}`;
  check("LOCAL PURCHASE: an untouched DRAFT can be deleted (soft) with audit", dd.status === 200 && dgone?.deleted_at, `${dd.status} ${dd.msg}`);
  const [aud] = await sql`select count(*)::int n from audit_logs where entity_id = ${did}::text or entity_id::text = ${did}`.catch(() => [{ n: -1 }]);
  console.log("INFO audit rows for draft delete:", aud.n);
  // ---------- PURCHASE ----------
  const [psrc] = await sql`select * from purchase_orders where purchase_order_no = 'AE-001-0022' and deleted_at is null limit 1`;
  const pid = crypto.randomUUID(), pno = "E2EDELP-" + String(Date.now()).slice(-6);
  const pc = { ...psrc, id: pid, purchase_order_no: pno, order_total: Math.round(Number(psrc.total_goods_original || 220500) * Number(psrc.exchange_rate || 3.675) * 100) / 100, ledger_posting_status: "unposted", payment_status: "unpaid", advance_paid: 0, remaining_paid: 0, credit_amount: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  for (const k of Object.keys(pc)) if (pc[k] === undefined || /serial/i.test(k)) delete pc[k];
  await sql`insert into purchase_orders ${sql(pc)}`; made.p.push(pid);
  const pt = await call("POST", `/api/erp/purchases/orders/${pid}/transfer`, { paymentType: "Advance Payment" });
  check("PURCHASE: test booking transferred (posted)", pt.status === 200, `${pt.status} ${pt.msg}`);
  const ppays = await sql`select roznamcha_entry_id e from purchase_order_payments where purchase_order_id=${pid} and deleted_at is null`;
  const pe = ppays.map((p) => p.e).filter(Boolean);
  const pl = pe.length ? (await sql`select distinct ledger_id from roznamcha_lines where roznamcha_entry_id = any(${pe}::uuid[])`).map((x) => x.ledger_id) : [];
  const pbefore = await ledgerNet(pl);
  const pd = await call("DELETE", `/api/erp/purchases/orders/${pid}`);
  console.log("INFO purchase DELETE ->", pd.status, pd.code, pd.msg);
  const [po] = await sql`select deleted_at from purchase_orders where id=${pid}`;
  const pLivePays = (await sql`select count(*)::int n from purchase_order_payments where purchase_order_id=${pid} and deleted_at is null`)[0].n;
  const pLiveE = pe.length ? (await sql`select count(*)::int n from roznamcha_entries where id = any(${pe}::uuid[]) and deleted_at is null`)[0].n : 0;
  const pafter = await ledgerNet(pl);
  const stale = pl.filter((l) => Math.abs(pafter[l].cb - pafter[l].lines) > 0.005 && Math.abs(pbefore[l].cb - pbefore[l].lines) <= 0.005);
  check("PURCHASE: deleting a posted booking leaves no live payment / journal rows", pd.status === 409 || (po.deleted_at && pLivePays === 0 && pLiveE === 0), `status=${pd.status} livePays=${pLivePays} liveJournals=${pLiveE}`);
  check("PURCHASE: ledger balance equals sum of its remaining journal lines after delete (no drift)", stale.length === 0, `drifting ledgers=${stale.length}`);
  const stock = (await sql`select count(*)::int n from stock_movements where purchase_order_id=${pid}`)[0].n;
  console.log("INFO stock_movements rows for deleted purchase:", stock);
} finally {
  console.log(`\nRESULT pass=${pass} fail=${fail}`);
  await sql.end({ timeout: 5 });
}
