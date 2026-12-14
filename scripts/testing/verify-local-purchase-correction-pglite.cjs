// Standalone TESTING proof using an isolated in-memory PostgreSQL database.
// Run: node scripts/testing/verify-local-purchase-correction-pglite.cjs
// Never reads DATABASE_URL, real credentials or real accounting data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { createHash } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const root = path.resolve(__dirname, "..", "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const planSource = read("lib/purchases/local-purchase-correction-simulation.ts");
const txnSource = read("lib/purchases/local-purchase-correction-transaction.ts");
const hash = x => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const schema = "\ncreate schema auth;\ncreate type ledger_scope as enum('super_admin','country','main_branch','city_branch');\ncreate type roznamcha_type as enum('super_admin','country','branch');\ncreate type payment_entry_type as enum('debit','credit');\ncreate table countries(id uuid primary key,iso2 text,iso3 text,name text);\ncreate table country_branches(id uuid primary key,code text,name text);\ncreate table city_branches(id uuid primary key,code text,name text);\ncreate table financial_periods(id uuid primary key default gen_random_uuid(),scope ledger_scope,country_id uuid,country_branch_id uuid,city_branch_id uuid,start_date date,end_date date,status text,period_name text,deleted_at timestamptz);\ncreate table ledgers(id uuid primary key,enterprise_account_id uuid,account_id uuid,country_id uuid,country_branch_id uuid,city_branch_id uuid,deleted_at timestamptz,debit_total numeric not null default 0,credit_total numeric not null default 0,current_balance numeric not null default 0,updated_at timestamptz);\ncreate table enterprise_accounts(id uuid primary key,debit_total numeric,credit_total numeric,current_balance numeric,updated_at timestamptz);\ncreate table roznamcha_entries(id uuid primary key default gen_random_uuid(),type roznamcha_type,country_id uuid,country_branch_id uuid,city_branch_id uuid,journal_no text unique,voucher_no text unique,entry_date date,payment_method_id uuid,reference_no text,narration text,status text,created_by uuid,posted_at timestamptz,super_admin_serial_number text,country_transaction_serial_number text,branch_transaction_serial_number text,source_module text,source_transaction_type text,source_transaction_id uuid,source_reference_no text,original_currency_code text,currency_name text,entry_category text,operational_domain text,updated_at timestamptz,deleted_at timestamptz);\ncreate unique index source_unique_fixture on roznamcha_entries(source_module,source_transaction_type,source_transaction_id) where status <> 'cancelled' and deleted_at is null;\ncreate table roznamcha_lines(id uuid primary key default gen_random_uuid(),roznamcha_entry_id uuid references roznamcha_entries,payment_entry_type payment_entry_type,account_id uuid,ledger_id uuid references ledgers,description text,debit numeric,credit numeric,currency text,usd_rate numeric,usd_amount numeric,super_admin_serial_number text,country_transaction_serial_number text,branch_transaction_serial_number text,main_branch_transaction_serial text,city_branch_transaction_serial text,entry_serial_number text);\ncreate table local_purchases(id uuid primary key,deleted_at timestamptz,number text,quantity numeric,amount numeric,original_ref uuid,active_voucher uuid,debit_account uuid,credit_account uuid,payment_supplier_account uuid);\ncreate table fixture_stock(id text primary key,qty numeric);\ncreate table fixture_payment(id text primary key);\ncreate table roznamcha_reversals(original_roznamcha_entry_id uuid primary key references roznamcha_entries,reversal_roznamcha_entry_id uuid unique references roznamcha_entries);\ncreate table fixture_audit(bill_id uuid primary key, original_id uuid unique, receipt jsonb);\ncreate sequence fixture_serials;\ncreate function auth.uid() returns uuid language sql stable as 'select current_setting(''fixture.actor'')::uuid';\ncreate function assert_enterprise_scope_access(ledger_scope,uuid,uuid,uuid) returns void language plpgsql as 'begin if auth.uid() is null then raise exception ''missing actor''; end if; end';\ncreate function is_super_admin() returns boolean language sql as 'select false';\ncreate function can_access_country(uuid) returns boolean language sql as 'select true';\ncreate function can_access_country_branch(uuid) returns boolean language sql as 'select true';\ncreate function can_access_city_branch(uuid) returns boolean language sql as 'select true';\ncreate function next_transaction_serial(text,text,text) returns text language sql as 'select $3 || ''-'' || nextval(''fixture_serials'')::text';\n";

const db=new PGlite();
const U=x=>'00000000-0000-4000-8000-'+String(x).padStart(12,'0');
const ids={countryId:U(1),countryBranchId:U(2),cityBranchId:U(3),companyId:U(4),op:U(5),reviewer:U(6),bill:U(7),approval:U(8),wl:U(9),pl:U(10),sl:U(11),warehouse:U(12),purchase:U(13),supplier:U(14)};
const scope={countryId:ids.countryId,countryBranchId:ids.countryBranchId,cityBranchId:ids.cityBranchId,companyId:ids.companyId};
const keys=[ids.wl,ids.pl,ids.sl], accounts=[ids.warehouse,ids.purchase,ids.supplier];
const dbModule={getDbUrl:()=> 'postgres://postgres@db.csesvyxxjivnkkozgopt.supabase.co/postgres',
withLocalPg: work=>work({begin:(isolation,body)=>db.transaction(async t=>{
 assert.equal(isolation,'isolation level serializable');
 await t.exec('set transaction isolation level serializable');
 const template=Object.assign(async (strings,...params)=>{
   const q=strings.map((s,i)=>s+(i<params.length?'$'+(i+1):'')).join('');
   return (await t.query(q,params)).rows;
 },{json:JSON.stringify});
 return body(template);
})})};
const simOut={}, txnOut={};
function load(s,name,exports,fn) {
 const out=ts.transpileModule(s,{fileName:name,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2017}}).outputText;
 vm.runInThisContext('(function(exports,require){'+out+'})')(exports,fn);
}
load(planSource,'correction-plan.ts',simOut,require);
load(txnSource,'correction-txn.ts',txnOut,n=>n.endsWith('local-postgres')?dbModule:n.endsWith('correction-simulation')?simOut:require(n));
const getFunction = (file, fn) => {
  const contents=fs.readFileSync(path.join(root,'supabase','migrations',file),'utf8');
  const fragment=contents.slice(contents.indexOf('CREATE OR REPLACE FUNCTION public.'+fn+'('));
  const end=fragment.indexOf('$function$',fragment.indexOf('$function$')+10)+10;
  assert(end>40);
  return fragment.slice(0,end)+';';
};
(async()=>{
 await db.exec(schema);
 await db.exec(getFunction('20261004_prod_reconcile_functions.sql','assert_financial_period_open'));
 await db.exec(getFunction('20261225_daily_exchange_rate_enterprise_audit.sql','post_roznamcha_entry'));
 await db.query("select set_config('fixture.actor',$1,false)",[ids.op]);
 await db.query("insert into countries values($1,'AE','ARE','UAE')",[scope.countryId]);
 await db.query("insert into country_branches values($1,'MB','Main branch')",[scope.countryBranchId]);
 await db.query("insert into city_branches values($1,'DXB','City branch')",[scope.cityBranchId]);
 await db.query("insert into financial_periods(scope,country_id,country_branch_id,city_branch_id,start_date,end_date,status,period_name) values('city_branch',$1,$2,$3,'2026-12-01','2026-12-31','open','Fixture period')",[scope.countryId,scope.countryBranchId,scope.cityBranchId]);
 for (let i=0;i<3;i++) await db.query("insert into ledgers(id,enterprise_account_id,country_id,country_branch_id,city_branch_id) values ($1,$2,$3,$4,$5)",[keys[i],accounts[i],scope.countryId,scope.countryBranchId,scope.cityBranchId]);
 const lines=[{ledgerId:ids.wl,paymentEntryType:'debit',debit:'357000.0000',credit:'0',currency:'AED',exchangeRate:'3.6725'},
 {ledgerId:ids.pl,paymentEntryType:'credit',debit:'0',credit:'357000.0000',currency:'AED',exchangeRate:'3.6725'}];
 const orig=(await db.query("select post_roznamcha_entry('branch',$1,$2,$3,'FIXTURE-ORIGINAL','FIXTURE-ORIGINAL','2026-12-12',null,'LP-FIXTURE-04','Synthetic legacy posting',$4::jsonb,false)::text as id",[scope.countryId,scope.countryBranchId,scope.cityBranchId,JSON.stringify(lines)])).rows[0].id;
 await db.query("update roznamcha_entries set source_module='local_purchase',source_transaction_type='local_purchase_transfer',source_transaction_id=$1,operational_domain='business' where id=$2",[ids.bill,orig]);
 await db.query("insert into local_purchases (id,number,quantity,amount,original_ref,active_voucher,debit_account,credit_account,payment_supplier_account) values($1,'LP-FIXTURE-04',2100,357000,$2,$2,$3,$4,$4)",[ids.bill,orig,ids.warehouse,ids.purchase]);
 await db.exec("insert into fixture_stock values('LOT-MATCHED-01',2100)");
 const originalLines=(await db.query("select rl.ledger_id::text as \"ledgerId\",null::text as \"accountId\",currency,usd_rate::text as rate,usd_amount::text as \"usdAmount\",debit::text,credit::text from roznamcha_lines rl where roznamcha_entry_id=$1",[orig])).rows;
 const snapshot={actor:{id:ids.op,correctionAuthorized:true,scope},
 bill:{id:ids.bill,number:'LP-FIXTURE-04',revision:'synthetic-bill-r1',scope,status:'posted',paymentMode:'credit',voucherId:orig,currency:'AED',total:'357000',quantity:'2100'},
 voucher:{id:orig,revision:'synthetic-voucher-v1',originalForBillId:ids.bill,status:'posted',sourceType:'local_purchase_transfer',scope,domain:'business',reversed:false,lines:originalLines},
 approval:{id:ids.approval,approved:true,expiresAt:'2026-12-14T00:00:00Z',approverId:ids.reviewer,billId:ids.bill,billRevision:'synthetic-bill-r1',voucherId:orig,voucherRevision:'synthetic-voucher-v1',debitAccountId:ids.purchase,creditAccountId:ids.supplier,currency:'AED',total:'357000',quantity:'2100',correctionDate:'2026-12-13',reason:'Synthetic confirmed accounting classification'},
 plannedDate:'2026-12-13',observedAt:'2026-12-13T10:00:00Z',
 ledgers:keys.map((id,i)=>({id,accountId:accounts[i],scope,active:true,currency:'AED',domain:'business'})),
 dependencies:{structuredPayments:'clear',legacyPayments:'clear',legacyMirror:'clear',taxOrExternalDocuments:'clear',derivedBalances:'clear',existingCorrection:'clear',openFinancialPeriod:'clear',financeReviewRef:'synthetic-fixture-review'}};
 const want=simOut.simulateLocalPurchaseCorrection(snapshot); assert.equal(want.status,'simulation_only',JSON.stringify(want));
 const req={billId:ids.bill,approvalId:ids.approval,expectedSnapshotHash:want.snapshotHash};
 let failAudit=true;
 const transaction=txnOut.testingLocalPurchaseCorrectionTransaction((t,post)=>{
   const baseline=()=>Promise.all([
    t`select number,quantity::text,amount::text,original_ref::text from public.local_purchases where id=${ids.bill}::uuid`,
    t`select id::text, source_transaction_id::text, voucher_no, entry_date, posted_at from public.roznamcha_entries where id=${orig}::uuid`,
    t`select id,qty::text from fixture_stock order by id`,
    t`select id from fixture_payment order by id`,
   ]).then(results=>Object.fromEntries(["immutableBillHash","immutableOriginalVoucherHash","stockHash","paymentsHash"].map((key,index)=>[key,hash(results[index])])));
   const readBalances=()=>t`select enterprise_account_id::text as "accountId",current_balance::text as balance from public.ledgers order by id`;
   const readNew= id => t`select r.payment_entry_type::text as side,r.ledger_id::text as "ledgerId",l.enterprise_account_id::text as "accountId",r.currency,
           (r.debit+r.credit)::text as amount,r.usd_rate::text as rate,r.usd_amount::text as "usdAmount"
        from public.roznamcha_lines r join public.ledgers l on l.id=r.ledger_id where r.roznamcha_entry_id=${id}::uuid`;
   // Independent fixture payment projection. Never substitute the voucher line;
   // the deployed Credit Payment UI is not run by this isolated proof.
   const paymentTarget=async bill=>(await t`select l.id::text as ledger,l.enterprise_account_id::text as account
      from local_purchases b join ledgers l on l.enterprise_account_id=b.payment_supplier_account
      where b.id=${bill}::uuid and l.deleted_at is null`)[0];
   let balances=[];
   return {
    lockFinanceScope:async()=>{await t`select id from roznamcha_entries where id=${orig}::uuid for update`;await t`select id from ledgers order by id for update`;return true;},
    authorizeOperator:async (actor,bill)=>actor===ids.op&&bill===ids.bill,
    findReceiptForBill:async bill=>(await t`select receipt from fixture_audit where bill_id=${bill}::uuid`)[0]?.receipt??null,
    verifyPersistedReceipt:async receipt=>{
      const target=await paymentTarget(receipt.billId);
      return target?.ledger===receipt.paymentAutoDebitLedgerId&&target?.account===receipt.paymentAutoDebitAccountId&&
        (await t`select id from local_purchases where id=${receipt.billId}::uuid and active_voucher=${receipt.replacementVoucherId}::uuid`).length===1;
    },
    loadAuthorizedSnapshot: async()=>snapshot,
    captureIntegrityBefore: async()=>{balances=await readBalances();return await baseline();},
    postContra: plan=>post(plan,'contra'),
    retainAndMarkOriginalReversed:async (plan,contra)=>{
      await t`insert into roznamcha_reversals values(${plan.originalVoucherId}::uuid,${contra}::uuid)`;
      await t`update roznamcha_entries set status='cancelled' where id=${plan.originalVoucherId}::uuid`;
    },
    postReplacement: plan=>post(plan,'replacement'),
    updateEffectiveBillPosting: (plan,postId)=>t`update local_purchases set active_voucher=${postId}::uuid,debit_account=${plan.replacement[0].accountId}::uuid,credit_account=${plan.replacement[1].accountId}::uuid,payment_supplier_account=${plan.replacement[1].accountId}::uuid where id=${plan.billId}::uuid`,
    inspectResult: async receipt=>{
      const [bill]=await t`select active_voucher::text as id,debit_account::text as dr,credit_account::text as cr from local_purchases where id=${ids.bill}::uuid`;
      const journal=await t`select id::text,status from roznamcha_entries where source_transaction_id=${ids.bill}::uuid and deleted_at is null`;
      const active=await t`select e.id::text from roznamcha_entries e where e.source_transaction_id=${ids.bill}::uuid and e.status<>'cancelled' and e.voucher_no not like 'REV-%' and not exists(select 1 from roznamcha_reversals r where r.reversal_roznamcha_entry_id=e.id)`;
      const detailed=await t`select distinct e.id::text from roznamcha_entries e join roznamcha_lines r on r.roznamcha_entry_id=e.id where e.source_transaction_id=${ids.bill}::uuid and e.deleted_at is null`;
      const final=await readBalances();
      const target=await paymentTarget(receipt.billId);
      return {...await baseline(), currentVoucherId:bill.id,currentDebitAccountId:bill.dr,currentCreditAccountId:bill.cr,
       paymentAutoDebitLedgerId:target?.ledger??null,paymentAutoDebitAccountId:target?.account??null,
       originalRetainedAndReversed:journal.some(row=>row.id===orig&&row.status==='cancelled'),
       replacementLinkedToBill:journal.some(row=>row.id===receipt.replacementVoucherId&&row.status==='posted'),
       contraLines:await readNew(receipt.contraVoucherId),replacementLines:await readNew(receipt.replacementVoucherId),
       detailedLedgerVoucherIds:detailed.map(r=>r.id),activeBusinessVoucherIds:active.map(r=>r.id),
       ledgerBalanceDelta:final.map(after=>({accountId:after.accountId,signedDebit:String(Number(after.balance)-Number(balances.find(r=>r.accountId===after.accountId).balance))})),
      };
    },
    appendUniqueAuditReceipt: async receipt=>{await t`insert into fixture_audit values(${receipt.billId}::uuid,${receipt.originalVoucherId}::uuid,${t.json(receipt)}::jsonb)`;if(failAudit)throw Error('injected audit failure');},
   };
 });
 const apply=()=>txnOut.applyLocalPurchaseCorrection({transaction,actorId:ids.op},req);
 await assert.rejects(apply(),/injected audit failure/);
 assert.equal((await db.query("select count(*)::int as ct from roznamcha_entries")).rows[0].ct,1);
 assert.equal((await db.query("select count(*)::int as ct from fixture_audit")).rows[0].ct,0);
 assert.equal((await db.query("select active_voucher::text as id from local_purchases")).rows[0].id,orig);
 failAudit=false;
 const result=await apply(); assert.equal(result.status,'applied');
 const replay=await apply(); assert.equal(replay.status,'replayed');assert.deepEqual(replay.receipt,result.receipt);
 const balances=(await db.query("select current_balance::text as balance from ledgers order by id")).rows.map(r=>Number(r.balance));
 assert.deepEqual(balances,[0,357000,-357000]);
 assert.equal((await db.query("select count(*)::int as ct from roznamcha_entries")).rows[0].ct,3);
 assert.equal((await db.query("select count(*)::int as ct from fixture_audit")).rows[0].ct,1);
 assert.equal((await db.query("select qty::int from fixture_stock")).rows[0].qty,2100);
 await db.query("update local_purchases set payment_supplier_account=$1 where id=$2",[ids.purchase,ids.bill]);
 await assert.rejects(apply(),/PREVIOUS_CORRECTION_REQUIRES_RECONCILIATION/);
 assert.equal((await db.query("select count(*)::int as ct from roznamcha_entries")).rows[0].ct,3);
 const ver=(await db.query("select current_setting('server_version') as v")).rows[0].v;
 console.log('PASS: embedded PostgreSQL '+ver+' executes actual repo posting kernel twice inside SERIALIZABLE; injected post-audit error rolls all postings/bill/receipt back; retry idempotent; correct ledger net, active Business view, audit Ledger visibility and 2,100 quantity unchanged. Auth/evidence bound to synthetic data; no hosted connection.');
 await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
