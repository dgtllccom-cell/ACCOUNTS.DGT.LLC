/** Execute the real report query against an isolated PGlite fixture, never a real ERP DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { NextRequest } from "next/server";
const fixture = vi.hoisted(()=>({ db: null as any, session: { isSuperAdmin:true, roles:["super_admin"], countryIds:[] as string[], countryBranchIds:[] as string[],cityBranchIds:[] as string[],assignments:[] as any[] } }));
// postgres.js tagged SQL fragments; preserve every bound value and nested fragment.
vi.mock("@/lib/db/local-postgres",()=>({
  withReadPg: async (fn:any)=>{
    class Fragment { constructor(public parts:any[]){} }
    const sql = (strings:TemplateStringsArray,...args:any[])=>new Fragment(strings.flatMap((s,i)=>i<args.length?[{raw:s},args[i] instanceof Fragment?args[i]:{value:args[i]}]:[{raw:s}]));
    sql.unsafe=(raw:string)=>new Fragment([{raw}]);
    const values:any[]=[];
    const flatten=(fragment:Fragment):string=>fragment.parts.map(p=>p instanceof Fragment?flatten(p):"raw" in p?p.raw:(values.push(p.value),"$"+values.length)).join("");
    const query=await fn(sql);
    return (await fixture.db.query(flatten(query),values)).rows;
  }
}));
vi.mock("@/lib/auth/session",()=>({requireErpSession:async()=>fixture.session}));
vi.mock("@/lib/api/scope-middleware",async()=>({
  ...(await vi.importActual<any>("@/lib/api/scope-middleware")),
  authorizeApiScope:()=>undefined // auth tested separately; exercise the real SQL scope predicates.
}));
vi.mock("@/lib/i18n/server",()=>({ getRequestLanguage: async()=>"en" }));
vi.mock("@/lib/i18n/localize-records",()=>({ localizeJoinedNames: async(rows:unknown[])=>rows }));
vi.mock("@/lib/api/response",()=>({
  apiOk:(data:unknown)=>Response.json({ok:true,data}),
  handleApiError:(error:unknown)=>{throw error;}
}));

import { GET } from "@/app/api/erp/journal/posted-payment-register/route";
const uuid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const AE=uuid(1), PK=uuid(2), DUBAI=uuid(3), KARACHI=uuid(4);
const PB=uuid(11), LP=uuid(12), SB=uuid(13), LS=uuid(14), PKB=uuid(15);
const billJ=(n:number)=>uuid(100+n);
const payJ=(n:number)=>uuid(200+n);
const payId=(n:number)=>uuid(300+n);
async function seedEntry(id:string,bill:string,country:string,branch:string,type:string,amount:number,ccy:string) {
  await fixture.db.query(`insert into roznamcha_entries(id,source_transaction_id,source_transaction_type,country_id,city_branch_id,status,entry_date,posted_at,voucher_no)
      values($1,$2,$3,$4,$5,'posted','2026-12-22','2026-12-22T10:00:00Z',$1::uuid::text)`,[id,bill,type,country,branch]);
  await fixture.db.query(`insert into roznamcha_lines(roznamcha_entry_id,currency,debit,credit,usd_rate,usd_amount)
      values($1,$2,$3,0,1,$3),($1,$2,0,$3,1,$3)`,[id,ccy,amount]);
}
async function read(area:string,source:string) {
  const req = { nextUrl: new URL("http://fixture/api?area="+area+"&source="+source) } as unknown as NextRequest;
  const res=await GET(req); expect(res.status).toBe(200); return (await res.json()).data;
}
beforeAll(async()=>{
  fixture.db = new PGlite();
  await fixture.db.exec(`
    create table countries(id uuid primary key,name text,currency_code text);
    create table country_branches(id uuid primary key,name text);
    create table city_branches(id uuid primary key,name text);
    create table purchase_orders(id uuid primary key,country_id uuid,country_branch_id uuid,city_branch_id uuid,
      purchase_order_no text,form_data jsonb,purchase_currency text,currency_code text, total_goods_original numeric,
      status text,ledger_posting_status text,deleted_at timestamptz,credit_amount numeric);
    create table local_purchases(id uuid primary key,country_id uuid,country_branch_id uuid,city_branch_id uuid,manual_bill_no text,
      contract_no text,journal_serial_no text, super_admin_serial text,purchase_currency text,final_cost numeric,status text,roznamcha_entry_id uuid,deleted_at timestamptz);
    create table sales_orders(id uuid primary key,country_id uuid,country_branch_id uuid,city_branch_id uuid,sales_order_no text,
      form_data jsonb,original_currency_code text,currency_code text,total_goods_original numeric,status text,ledger_posting_status text,deleted_at timestamptz);
    create table purchase_order_payments(id uuid primary key,purchase_order_id uuid,local_purchase_id uuid,roznamcha_entry_id uuid,
      kind text,amount numeric,currency_code text,applied_purchase_amount numeric,posted_to_journal boolean,status text,deleted_at timestamptz);
    create table sales_order_payments(id uuid primary key,sales_order_id uuid,roznamcha_entry_id uuid,payment_kind text,amount numeric,currency_code text,status text,deleted_at timestamptz);
    create table roznamcha_entries(id uuid primary key, source_transaction_id uuid,source_transaction_type text,country_id uuid,country_branch_id uuid,city_branch_id uuid,
      status text,entry_date date,posted_at timestamptz,voucher_no text,deleted_at timestamptz);
    create table roznamcha_lines(id serial primary key,roznamcha_entry_id uuid,currency text,debit numeric,credit numeric,usd_rate numeric,usd_amount numeric,ledger_id uuid);
    create table roznamcha_reversals(original_roznamcha_entry_id uuid,reversal_roznamcha_entry_id uuid);
    create table daily_usd_rates(id uuid primary key,country_id uuid,country_branch_id uuid,currency_code text,rate_date date,
      effective_from timestamptz,created_at timestamptz,deleted_at timestamptz,superseded_at timestamptz,debit_rate numeric,credit_rate numeric,buying_rate numeric,selling_rate numeric);
    insert into countries values ('${AE}','United Arab Emirates','AED'),('${PK}','Pakistan','PKR');
    insert into city_branches values ('${DUBAI}','Dubai'),('${KARACHI}','Karachi');
    insert into daily_usd_rates values
      ('${uuid(501)}','${AE}',null,'AED','2026-12-22','2026-12-22T07:00Z','2026-12-22T07:00Z',null,'2026-12-22T08:00Z',4,5,4,5),
      -- Later backdated correction: must NOT replace the historical snapshot.
      ('${uuid(502)}','${AE}',null,'AED','2026-12-22','2026-12-22T08:00Z','2026-12-23T07:00Z',null,null,9,10,9,10),
      ('${uuid(503)}','${PK}',null,'PKR','2026-12-22','2026-12-22T07:00Z','2026-12-22T07:00Z',null,null,280,281,280,281);
    insert into purchase_orders(id,country_id,city_branch_id,purchase_order_no,form_data,purchase_currency,currency_code,total_goods_original,status,ledger_posting_status,credit_amount)
      values ('${PB}','${AE}','${DUBAI}','P-B','{"form":{"paymentType":"Credit"}}','PKR','PKR',7900,'posted','posted',7900),
      ('${PKB}','${PK}','${KARACHI}','PK-B','{"form":{"paymentType":"Credit"}}','PKR','PKR',28000,'posted','posted',28000);
    insert into local_purchases(id,country_id,city_branch_id,manual_bill_no,purchase_currency,final_cost,status,roznamcha_entry_id)
      values ('${LP}','${AE}','${DUBAI}','P-L','AED',400,'posted','${billJ(12)}');
    insert into sales_orders(id,country_id,city_branch_id,sales_order_no,form_data,currency_code,total_goods_original,status,ledger_posting_status)
      values ('${SB}','${AE}','${DUBAI}','S-B','{"form":{"saleSource":"booking"},"workflow":{"transferPostedPaymentId":"${payId(13)}"}}','AED',500,'posted','posted'),
      ('${LS}','${AE}','${DUBAI}','S-L','{"form":{"saleSource":"local"}}','AED',1000,'posted','posted');
  `);
  await seedEntry(billJ(11),PB,AE,DUBAI,"purchase_booking_transfer",100,"AED");
  await seedEntry(billJ(12),LP,AE,DUBAI,"local_purchase_transfer",400,"AED");
  await seedEntry(billJ(13),SB,AE,DUBAI,"sales_transfer_to_payment",500,"AED");
  await seedEntry(billJ(14),LS,AE,DUBAI,"sales_transfer_to_payment",1000,"AED");
  await seedEntry(billJ(15),PKB,PK,KARACHI,"purchase_booking_transfer",28000,"PKR");
  await seedEntry(payJ(14),LS,AE,DUBAI,"sales_payment",100,"AED");
  await fixture.db.exec(`
    insert into purchase_order_payments(id,purchase_order_id,roznamcha_entry_id,kind,amount,currency_code,posted_to_journal,status)
      values ('${payId(11)}','${PB}','${billJ(11)}','booking',7900,'PKR',true,'posted');
    insert into sales_order_payments values ('${payId(13)}','${SB}','${billJ(13)}','advance',500,'AED','posted',null),
      ('${payId(14)}','${LS}','${payJ(14)}','credit',100,'AED','posted',null);
  `);
},30000);
afterAll(async()=>{await fixture.db?.close()});
describe("posted register real SQL fixture (four sources / historical rates / scopes)",()=>{
  it("isolates purchase booking and local bills; historical rate from same country & posting date, never later correction",async()=>{
    const booking=await read("purchase","booking"), local=await read("purchase","local");
    expect(booking.scopeCard).toBe("countries"); expect(booking.rows).toHaveLength(2); expect(local.rows).toHaveLength(1);
    expect(booking.rows.find((r:any)=>r.id===PB)).toMatchObject({paid:0,total:100,totalUsd:25,rate:4,due:100});
    expect(booking.rows.find((r:any)=>r.id===PKB)).toMatchObject({paid:0,totalUsd:100,rate:280});
    expect(local.rows[0]).toMatchObject({id:LP,total:400,paid:0,due:400,totalUsd:100});
  });
  it("never treats a legacy Sales transfer with kind advance as a receipt, counts a real local receipt",async()=>{
    const booking=await read("sales","booking"), local=await read("sales","local");
    expect(booking.rows).toHaveLength(1);expect(local.rows).toHaveLength(1);
    expect(booking.rows[0]).toMatchObject({id:SB,total:500,paid:0,due:500,totalUsd:100});
    expect(local.rows[0]).toMatchObject({id:LS,total:1000,paid:100,due:900,totalUsd:200,paidUsd:20,dueUsd:180});
    expect(local.rows[0].payments[0].usd).toBe(25); // receipt's own DR rate
  });
  it("recognises a local purchase payment whose voucher carries no type, but never an unlinked or wrongly typed one",async()=>{
    const pay=async(n:number,type:string|null,amount:number,linked:boolean)=>{
      await seedEntry(payJ(n),null as any,AE,DUBAI,type as any,amount,"AED");
      await fixture.db.query("insert into purchase_order_payments(id,local_purchase_id,roznamcha_entry_id,kind,amount,currency_code,posted_to_journal,status) values($1,$2,$3,'credit',$4,'AED',$5,'posted')",[payId(n),LP,payJ(n),amount,linked]);
    };
    const clear=async()=>{ for (const n of [41,42]) { await fixture.db.query("delete from purchase_order_payments where id=$1",[payId(n)]); await fixture.db.query("delete from roznamcha_lines where roznamcha_entry_id=$1",[payJ(n)]); await fixture.db.query("delete from roznamcha_entries where id=$1",[payJ(n)]); } };
    try {
      await pay(41,null,150,true);
      const data=await read("purchase","local");
      expect(data.rows[0]).toMatchObject({id:LP,total:400,paid:150,due:250});
      expect(data.rows[0].issues.join()).not.toContain("Unverified");
      expect(data.rows[0].payments).toHaveLength(1);
      await pay(42,"expense",50,true);
      expect((await read("purchase","local")).rows[0]).toMatchObject({paid:null,due:null});
      await clear(); await pay(41,null,150,false);
      expect((await read("purchase","local")).rows[0]).toMatchObject({paid:null,due:null});
    } finally { await clear(); }
  });
  it("country admin gets only the country's posted bills with branch-card mode and no USD",async()=>{
    fixture.session={...fixture.session,isSuperAdmin:false,roles:["country_admin"],countryIds:[AE],cityBranchIds:[DUBAI]};
    try { const data=await read("purchase","booking");expect(data.scopeCard).toBe("branches");expect(data.showUsd).toBe(false);expect(data.rows).toHaveLength(1);expect(data.rows[0]).toMatchObject({id:PB,branchId:DUBAI,total:100,totalUsd:null}); }
    finally{fixture.session={...fixture.session,isSuperAdmin:true,roles:["super_admin"],countryIds:[],cityBranchIds:[]}}
  });
  it("real scope SQL filters to the branch; USD values redacted from country/branch viewer",async()=>{
    fixture.session={...fixture.session,isSuperAdmin:false,roles:["accountant"],countryIds:[AE],cityBranchIds:[DUBAI]};
    try {const data=await read("purchase","booking");expect(data.showUsd).toBe(false);expect(data.scopeCard).toBe("branch");expect(data.rows).toHaveLength(1);expect(data.rows[0]).toMatchObject({id:PB,totalUsd:null,rate:null,total:100,paid:0});}
    finally{fixture.session={...fixture.session,isSuperAdmin:true,roles:["super_admin"],countryIds:[],cityBranchIds:[]}}
  });
});
