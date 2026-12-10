import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

// Verifies real checked-in SQL against a fresh in-memory PostgreSQL engine. Never connects
// to an ERP server nor reads its environment. Run with PGLITE_MODULE set to the isolated
// @electric-sql/pglite entry file, or install that package locally without saving it.
const modulePath = process.env.PGLITE_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : '@electric-sql/pglite');
const cwd = fileURLToPath(new URL('../..', import.meta.url));
const schema = (name) => readFileSync(cwd+'/supabase/migrations/'+name+'.sql','utf8');
const code = readFileSync(cwd+'/lib/services/goods-transfer-service.ts','utf8')
  .replace(/import \{ ApiClientError \}[^\n]+/, 'class ApiClientError extends Error { constructor(message, opts) { super(message); Object.assign(this, opts); } }')
  .replace(/import \{ localizeRecordNames \}[^\n]+/, '')
  // Transfer & Verification flow labels (main) are plain constants; inline them for this standalone replay.
  .replace(/import \{ EXPORT_PLACE_PREFIX, SHORTAGE_PLACE[^\n]+/, 'const EXPORT_PLACE_PREFIX = "Export: "; const SHORTAGE_PLACE = "Shortage / Damage";');
const s = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(code,{compilerOptions:{
  module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022
}}).outputText).toString('base64'));
const db = new PGlite();
await db.exec(`
CREATE TABLE countries(id uuid primary key, name text);
CREATE TABLE states_provinces(id uuid primary key); CREATE TABLE cities(id uuid primary key);
CREATE TABLE country_branches(id uuid primary key, name text);
CREATE TABLE city_branches(id uuid primary key, name text, city_name text);
CREATE TABLE profiles(id uuid primary key);
CREATE TABLE goods(id uuid primary key, goods_name text, chs_code text);
CREATE TABLE goods_variations(id uuid primary key);
CREATE TABLE products(id uuid primary key, product_code text, product_name text, hs_code text, country_id uuid, is_active boolean, created_at timestamptz, updated_at timestamptz);
CREATE TABLE warehouses(id uuid primary key, account_id uuid, warehouse_name text, warehouse_code text, country_id uuid, status text, is_active boolean, deleted_at timestamptz);
CREATE TABLE enterprise_accounts(id uuid primary key, country_id uuid, country_branch_id uuid, city_branch_id uuid, code text, account_number text, deleted_at timestamptz);
CREATE TABLE enterprise_account_warehouses(warehouse_id uuid, account_id uuid, is_primary boolean);
CREATE TABLE local_purchases(id uuid primary key, status text, warehouse_transfer_status text, updated_at timestamptz);
CREATE TABLE product_inventory_balances(product_id uuid, country_id uuid, country_branch_id uuid, city_branch_id uuid, warehouse_id uuid, quantity_on_hand numeric, quantity_reserved numeric, updated_at timestamptz);
CREATE TABLE purchase_lane_loads(source_type text, local_purchase_id uuid, source_id uuid, disposition text, disposition_final boolean, stock_movement_id uuid, deleted_at timestamptz);
CREATE TABLE journal_stock_transfers(local_purchase_id uuid, deleted_at timestamptz, destination_type text, warehouse_id uuid);
CREATE TABLE journal_entries(id uuid primary key, source_id uuid not null, source_type text not null);
CREATE TABLE journal_lines(id uuid primary key, entry_id uuid not null, debit numeric not null, credit numeric not null, currency text not null);
CREATE TABLE roznamcha_entries(id uuid primary key, source_id uuid not null, source_type text not null);
CREATE TABLE roznamcha_lines(id uuid primary key, entry_id uuid not null, debit numeric not null, credit numeric not null, currency text not null);
`);
await db.exec(schema('20260814_stock_movements'));
await db.exec(schema('20261231_goods_transfer_journal'));
await db.exec(schema('20261265_goods_transfer_provider_location'));
const [country,branch,city,cityB,whA,whB,whC,accountA,accountB,accountC,purchase,goods,lot,actor] = Array.from({length:14},()=>crypto.randomUUID());
await db.query('INSERT INTO countries VALUES ($1,\'UAE\')',[country]);
await db.query('INSERT INTO country_branches VALUES ($1,\'Main\')',[branch]);
await db.query('INSERT INTO city_branches VALUES ($1,\'Dubai A\',\'Dubai A\'),($2,\'Dubai B\',\'Dubai B\')',[city,cityB]);
await db.query('INSERT INTO profiles VALUES ($1)',[actor]);
await db.query('INSERT INTO goods VALUES ($1,\'Walnuts\',\'080232\')',[goods]);
await db.query("INSERT INTO local_purchases(id,status,warehouse_transfer_status,updated_at) VALUES ($1,'posted',null,now())",[purchase]);
for (const [entries, lines] of [['journal_entries','journal_lines'], ['roznamcha_entries','roznamcha_lines']]) {
  const voucher = crypto.randomUUID();
  await db.query(`INSERT INTO ${entries} VALUES ($1,$2,'local_purchase')`,[voucher,purchase]);
  await db.query(`INSERT INTO ${lines} VALUES (gen_random_uuid(),$1,25000,0,'AED'),(gen_random_uuid(),$1,0,25000,'AED')`,[voucher]);
}
for (const [i,w,acc,whCity] of [[1,whA,accountA,city],[2,whB,accountB,cityB],[3,whC,accountC,city]]) {
  await db.query("INSERT INTO enterprise_accounts VALUES ($1,$2,$3,$4,$5,$6,null)",[acc,country,branch,whCity,'WH'+i,'ACC-00000'+i]);
  await db.query("INSERT INTO warehouses VALUES ($1,$2,$3,$4,$5,'Active',true,null)",[w,acc,'Warehouse '+i,'WH'+i,country]);
}
await db.exec(`
BEGIN;
INSERT INTO purchase_lots(id,lot_ref,line_key,local_purchase_id,goods_id,goods_name,country_id,country_branch_id,city_branch_id,qty_purchased,unit_name)
VALUES ('${lot}','LOT-FIXTURE','0001','${purchase}','${goods}','Walnuts','${country}','${branch}','${city}',2500,'Cartons');
INSERT INTO lot_stock(lot_id,state,location_label,qty) VALUES ('${lot}','available','Purchase location',2500);
COMMIT;
`);
function asTag(conn) {
  const tag = (chunks,...values) => {
    const node={asFragment:true,chunks,values};
    function run() {
      const params=[];
      const compile = ({chunks,values}) => chunks.reduce((sql,chunk,i)=> {
        if (i >= values.length) return sql+chunk;
        const val=values[i];
        return sql + chunk + (val?.asFragment ? compile(val) : (params.push(val?.jsonValue ?? val), '$'+params.length));
      },'');
      return conn.query(compile(node),params).then(x=>x.rows);
    }
    return Object.assign(node,{then:(accept,reject)=>run().then(accept,reject)});
  };
  tag.json=(obj)=>({jsonValue:JSON.stringify(obj)});
  return tag;
}
const tx=(fn)=>db.transaction(conn=>fn(asTag(conn)));
const authorizeWarehouse = (wh) => { assert.equal(wh.country_id,country); assert.ok(wh.account_no); };
const inventory = async () => {
  const {rows}=await db.query('SELECT warehouse_id,quantity_on_hand FROM product_inventory_balances');
  return [whA,whB,whC].map(w=>Number(rows.find(r=>r.warehouse_id===w)?.quantity_on_hand ?? 0));
};
const financialSnapshot = async () => {
  const snapshot = {};
  for (const table of ['journal_entries','journal_lines','roznamcha_entries','roznamcha_lines']) {
    snapshot[table] = (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
  }
  return snapshot;
};
const originalFinance = await financialSnapshot();
const state = async (mirrors, transit, expectedAvailable = 2500 - transit) => {
  assert.deepEqual(await financialSnapshot(), originalFinance);

  const {rows:[r]}=await db.query(`SELECT sum(qty) filter(where state='available') as available,sum(qty) filter(where state='in_transit') as transit,sum(qty) as original FROM lot_stock`);
  assert.deepEqual([Number(r.available),Number(r.transit),Number(r.original)],[expectedAvailable,transit,2500]);
  assert.deepEqual(await inventory(),mirrors);
};
const input={lotId:lot,userId:actor,authorizeWarehouse};
const initial={...input,purpose:'own_warehouse',qty:2500,idempotencyKey:'initialize-one',source:{label:'Purchase location'},dest:{warehouseId:whA}};
// One entry is recorded once: a second "hold" of the same goods is refused.
const hold={...input,purpose:'hold',qty:2500,idempotencyKey:'hold-first',source:{label:'Purchase location'}};
await db.exec(`ALTER TABLE local_purchases ADD COLUMN loading_details jsonb; UPDATE local_purchases SET loading_details='{"entries":[{"id":"L1"}]}'`);
await assert.rejects(tx(t=>s.createTransfer(t,{...hold,idempotencyKey:'hold-after-loading'})),e=>e.code==='ALREADY_TRANSFERRED');
await db.exec('UPDATE local_purchases SET loading_details=null');
await tx(t=>s.createTransfer(t,hold));
await assert.rejects(tx(t=>s.createTransfer(t,{...hold,idempotencyKey:'hold-second'})),e=>e.code==='ALREADY_TRANSFERRED');
const alloc=await tx(t=>s.createTransfer(t,initial));
await state([2500,0,0],0);
assert.equal((await tx(t=>s.createTransfer(t,initial))).replayed,true);
await assert.rejects(tx(t=>s.createTransfer(t,{...initial,dest:{warehouseId:whB}})),e=>e.code==='TRANSFER_KEY_CONFLICT');
await assert.rejects(tx(t=>s.createTransfer(t,{...initial,idempotencyKey:'legacy-second',source:{warehouseId:whA},dest:{warehouseId:whB}})),e=>e.code==='ALREADY_TRANSFERRED');
await assert.rejects(tx(t=>s.createTransfer(t,{...hold,idempotencyKey:'hold-in-warehouse',source:{warehouseId:whA}})),e=>e.code==='ALREADY_TRANSFERRED');
const sourceSnapshot = async (wh) => {
  const [position] = (await db.query("SELECT id,qty FROM lot_stock WHERE warehouse_id=$1 AND state='available'",[wh])).rows;
  return { warehouseId: wh, stockRowId: position.id, expectedQty: Number(position.qty) };
};
let dispatch={...input,purpose:'dgt_warehouse',warehouseIntent:'dispatch',qty:1000,idempotencyKey:'dispatch-first',source:await sourceSnapshot(whA),dest:{warehouseId:whB},transport:{vehicleNo:'TESTTRUCK',driverName:'DEV DRIVER',driverPhone:'5551234',dispatchDate:'2026-12-05'}};
await assert.rejects(tx(t=>s.createTransfer(t,{...dispatch,transport:{}})),e=>e.code==='DISPATCH_DETAILS_REQUIRED');
await assert.rejects(tx(t=>s.createTransfer(t,{...dispatch,qty:2501})),e=>e.code==='INSUFFICIENT_STOCK');
await state([2500,0,0],0);
const first=await tx(t=>s.createTransfer(t,dispatch));
await state([1500,0,0],1000);
await assert.rejects(tx(t=>s.createTransfer(t,{...dispatch,idempotencyKey:'new-key-stale-window'})),e=>e.code==='WAREHOUSE_SOURCE_CHANGED');
assert.equal((await tx(t=>s.createTransfer(t,dispatch))).replayed,true);
await state([1500,0,0],1000);
await db.query("UPDATE warehouses SET warehouse_name='Renamed B' WHERE id=$1",[whB]);
await assert.rejects(tx(t=>s.receiveTransfer(t,first.transfer.id,{userId:actor,authorizeWarehouse})),e=>e.code==='UNLOADING_DETAILS_REQUIRED');
const receiving = {userId:actor,authorizeWarehouse,unloading:{unloadingDate:'2026-12-06',receivedDate:'2026-12-06'}};
const receipt = await tx(t=>s.receiveTransfer(t,first.transfer.id,receiving));
assert.equal(receipt.transfer.status,'completed');
assert.equal((await tx(t=>s.receiveTransfer(t,first.transfer.id,receiving))).replayed,true);
await state([1500,1000,0],0);
assert.equal((await db.query('SELECT city_branch_id FROM stock_movements WHERE warehouse_id=$1',[whB])).rows[0].city_branch_id,cityB);
await assert.rejects(tx(t=>s.cancelTransfer(t,first.transfer.id,{reason:'Return receipt',warehouseReversal:true,authorizeWarehouse,userId:actor})),e=>e.code==='USE_WAREHOUSE_RETURN');
const correction={...input,purpose:'own_warehouse',warehouseIntent:'correction',qty:1000,previousTransferId:first.transfer.id,idempotencyKey:'correction-one',source:{warehouseId:whB},dest:{warehouseId:whC},notes:'Actual delivery at warehouse C'};
await assert.rejects(tx(t=>s.createTransfer(t,{...correction,authorizeWarehouse:undefined})),e=>e.code==='CORRECTION_DETAILS_REQUIRED');
const corrected=await tx(t=>s.createTransfer(t,correction));
assert.equal(corrected.transfer.transport.approvedBy,actor);
assert.equal(corrected.transfer.transport.previousTransferId,first.transfer.id);
await state([1500,0,1000],0);
await assert.rejects(tx(t=>s.createTransfer(t,{...correction,idempotencyKey:'second-correction'})),e=>e.code==='WAREHOUSE_POSITION_CHANGED');
await assert.rejects(tx(t=>s.cancelTransfer(t,corrected.transfer.id,{reason:'Control',userId:actor})),e=>e.code==='WRONG_REVERSAL_WORKFLOW');
const reversal={reason:'Destination verified as B after review',userId:actor,warehouseReversal:true,authorizeWarehouse};
const reversed = await tx(t=>s.cancelTransfer(t,corrected.transfer.id,reversal));
assert.equal(reversed.transfer.status,'returned');
assert.equal(reversed.transfer.transport.reversalApprovedBy,actor);
await assert.rejects(tx(t=>s.cancelTransfer(t,corrected.transfer.id,reversal)),e=>e.code==='TRANSFER_ALREADY_REVERSED'&&/already been reversed/.test(e.message));
await state([1500,1000,0],0);
await assert.rejects(tx(t=>s.cancelTransfer(t,alloc.transfer.id,reversal)),e=>e.code==='WAREHOUSE_POSITION_CHANGED');
const newSource = await sourceSnapshot(whA);
const lastMove=await tx(t=>s.createTransfer(t,{...dispatch,source:newSource,qty:500,idempotencyKey:'dispatch-second'}));
await state([1000,1000,0],500);
await assert.rejects(tx(t=>s.cancelTransfer(t,lastMove.transfer.id,reversal)),e=>e.code==='SOURCE_RETURN_CONFIRMATION_REQUIRED');
await tx(t=>s.cancelTransfer(t,lastMove.transfer.id,{...reversal,stockAtSourceConfirmed:true}));
await state([1500,1000,0],0);
const short=await db.query('SELECT count(*) AS n FROM goods_transfers');
await db.query('UPDATE product_inventory_balances SET quantity_on_hand=0 WHERE warehouse_id=$1',[whA]);
await assert.rejects(tx(t=>s.createTransfer(t,{...dispatch,source:newSource,qty:500,idempotencyKey:'mirror-short'})),e=>e.code==='WAREHOUSE_BALANCE_MISMATCH');
assert.equal(Number((await db.query('SELECT count(*) AS n FROM goods_transfers')).rows[0].n),Number(short.rows[0].n));
await assert.rejects(db.query("UPDATE lot_movements SET notes='modified'"),/append-only/);
await assert.rejects(db.query("UPDATE lot_stock SET qty=qty+2500 WHERE warehouse_id=$1",[whA]),/out of balance/);
await db.query("INSERT INTO purchase_lane_loads VALUES ('local_purchase',$1,$1,'warehouse',true,gen_random_uuid(),null)",[purchase]);
await assert.rejects(tx(t=>s.assertNoLegacyWarehouseReceipt(t,purchase)),e=>e.code==='LEGACY_WAREHOUSE_RECEIPT');
assert.deepEqual(await financialSnapshot(), originalFinance);
console.log('PASS: isolated PostgreSQL engine. 2,500 Cartons conserved; duplicate or stale submits rejected; partial dispatch and receiving; destination scope after rename; approved correction and reversal with return confirmation; strict rollback, immutable history, legacy guard, no vouchers.');
await db.close();
