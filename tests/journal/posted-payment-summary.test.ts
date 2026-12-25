import { describe, it, expect } from "vitest";
import { reconcilePostedBill, postedSummary, usdAtPosting, paymentScopeCard, paymentScopeGroups, postedBillFigures, postedBillIndex, postedBillKey, verifiedBillStatus, type AuditVoucher, type PostedBillInput } from "@/lib/journal/posted-payment-summary";
const voucher = (v: Partial<AuditVoucher> = {}): AuditVoucher => ({
  id: "posting", journalId:"j1", role:"bill", kind:"booking", date:"2026-12-22",
  postedAt:"2026-12-22T10:00:00Z", currency:"AED", debit:278522.73, credit:278522.73,
  rate:3.6725, rateId:"daily-rate-1", rateEffectiveFrom:"2026-12-22T08:00:00Z",
  savedRate:3.6725, savedUsd:75840.0899, debitRate:3.6725, creditRate:3.67, voucherNo:"JV1",
  appliedOriginal:null,paymentAmount:null,paymentCurrency:null,verified:true,...v
});
const bill = (v: Partial<PostedBillInput> = {}): PostedBillInput => ({
  id:"b1", area:"purchase", source:"booking", billNo:"AE-001-0002", countryId:"ae",
  country:"United Arab Emirates", branch:"Dubai", currency:"AED", originalCurrency:"PKR",
  originalTotal:22059000, posted:true, endorsement:false, vouchers:[voucher()], ...v
});
describe("posted payment register — no invented payment / historical FX", () => {
  it("a posted credit bill with no payment is unpaid, not paid credit amount, and DR + CR is not doubled", () => {
    const row = reconcilePostedBill(bill(),true);
    expect(row.total).toBe(278522.73);
    expect(row.paid).toBe(0);
    expect(row.due).toBe(278522.73);
    expect(row.totalUsd).toBeCloseTo(75840.09,2);
    expect(row.paidUsd).toBe(0);
    expect(row.dueUsd).toBe(row.totalUsd);
  });
  it("uses the country and bill's dated rate, even within a single country's summary", () => {
    const uae = reconcilePostedBill(bill(),true);
    const pkr = reconcilePostedBill(bill({id:"pk",country:"Pakistan",currency:"PKR",originalCurrency:"PKR",originalTotal:28000,
      vouchers:[voucher({currency:"PKR",debit:28000,credit:28000,rate:280,savedUsd:100})]}),true);
    expect(postedSummary([uae,pkr],true).total).toBeCloseTo(75940.0899,4);
    expect(postedSummary([pkr],true).total).toBe(100);
    expect(postedSummary([pkr],false).total).toBe(28000);
    expect(postedSummary([uae,pkr],false).total).toBeNull();
  });
  it("local purchase credit obligation and duplicate initial voucher do not create a payment", () => {
    const r = reconcilePostedBill(bill({source:"local",originalCurrency:"AED",vouchers:[voucher(),voucher({id:"direct-journal"})]}),true);
    expect(r.paid).toBe(0); expect(r.vouchers).toHaveLength(1);
  });
  it("sales receipt and purchase payment count only actual verified vouchers", () => {
    const p = voucher({id:"payment",role:"payment",kind:"credit",journalId:"j2",debit:100,credit:100,rate:3.70});
    for (const area of ["purchase","sales"] as const) {
      for (const source of ["local","booking"] as const) {
        const r = reconcilePostedBill(bill({area,source,originalCurrency:"AED",vouchers:[voucher(),p]}),true);
        expect(r.paid).toBe(100);
        expect(r.due).toBeCloseTo(278422.73,4);
        expect(r.payments[0].usd).toBeCloseTo(100/3.70,4);
        expect(r.paidUsd! + r.dueUsd!).toBeCloseTo(r.totalUsd!,4);
      }
    }
  });
  it("exact foreign amount allocations preserve bill FX separately from payment-day cash value", () => {
    const r=reconcilePostedBill(bill({originalTotal:7900,vouchers:[voucher({debit:100,credit:100,savedUsd:null}),voucher({id:"p",role:"payment",kind:"credit",journalId:"j2",debit:55,credit:55,appliedOriginal:3950,rate:3.70})]}),true);
    expect(r.paid).toBe(50); expect(r.due).toBe(50); expect(r.payments[0].local).toBe(55);
  });
  it("a missing or unbalanced voucher and unclassified legacy receipt are not a paid zero or a paid bill", () => {
    const bad = voucher({id:"bad",role:"payment",journalId:"bad",credit:5,debit:10});
    expect(reconcilePostedBill(bill({vouchers:[voucher(),bad]}),true).paid).toBeNull();
    expect(reconcilePostedBill(bill({vouchers:[voucher(),voucher({id:"unknown",journalId:"other",role:"unknown"})]}),true).paid).toBeNull();
    expect(reconcilePostedBill(bill({vouchers:[voucher({credit:5})]}),true).total).toBeNull();
  });
  it("missing historical rate never falls back to a fake USD 1 or today's rate", () => {
    const r = reconcilePostedBill(bill({vouchers:[voucher({rate:null,savedRate:null,savedUsd:null,savedSnapshotVerified:false})]}),true);
    expect(r.totalUsd).toBeNull(); expect(r.paidUsd).toBe(0);
    expect(postedSummary([r],true).total).toBeNull();
    expect(usdAtPosting(4,"USD",null)).toBe(4);
  });
  it("recovers missing daily history from a complete immutable posted snapshot across all four options", () => {
    const missingHistory = { rate:null,rateId:null,rateEffectiveFrom:null,debitRate:null,creditRate:null,
      debit:735,credit:735,savedRate:3.675,savedUsd:200,savedSnapshotVerified:true };
    for (const area of ["purchase","sales"] as const) {
      for (const source of ["booking","local"] as const) {
        const row=reconcilePostedBill(bill({area,source,originalCurrency:"AED",vouchers:[voucher(missingHistory)]}),true);
        expect(row).toMatchObject({total:735,paid:0,due:735,rate:3.675,totalUsd:200,paidUsd:0,dueUsd:200});
        expect(row.vouchers[0]).toMatchObject({rateSource:"saved",rateId:null});
        expect(area==="purchase"?row.vouchers[0].debitRate:row.vouchers[0].creditRate).toBe(3.675);
        expect(postedBillFigures(row)).toMatchObject({totalUsd:200,paidUsd:0,dueUsd:200});
        expect(postedSummary([row],true)).toMatchObject({total:200,paid:0,due:200});
      }
    }
  });
  it("rejects placeholder 1, zero, inconsistent, incomplete and unbalanced saved snapshots", () => {
    const base={rate:null,debit:735,credit:735,savedRate:3.675,savedUsd:200,savedSnapshotVerified:true};
    for (const invalid of [{savedRate:1,savedUsd:735},{savedRate:0,savedUsd:0},{savedUsd:999},
      {savedSnapshotVerified:false},{credit:734},{verified:false},{currency:"PKR"}]) {
      const row=reconcilePostedBill(bill({vouchers:[voucher({...base,...invalid})]}),true);
      expect(row.totalUsd).toBeNull();
      expect(row.issues).toContain("Missing posting rate");
    }
  });
  it("prioritizes the exact historical rate over a conflicting saved snapshot", () => {
    const row=reconcilePostedBill(bill({vouchers:[voucher({debit:735,credit:735,rate:3.5,savedRate:3.675,savedUsd:200,savedSnapshotVerified:true})]}),true);
    expect(row.totalUsd).toBe(210);
    expect(row.vouchers[0].rateSource).toBe("historical");
    expect(row.issues).toContain("Saved USD differs from posting rate");
  });
  it("values only actual payments from the saved payment-side snapshot; bill-date values reconcile",()=>{
    const row=reconcilePostedBill(bill({originalCurrency:"AED",vouchers:[voucher({debit:735,credit:735,rate:null,savedRate:3.675,savedUsd:200,savedSnapshotVerified:true}),
      voucher({id:"p",role:"payment",kind:"credit",journalId:"j2",debit:147,credit:147,rate:null,savedRate:4,savedUsd:36.75,savedSnapshotVerified:true})]}),true);
    expect(row).toMatchObject({paid:147,totalUsd:200,paidUsd:40,dueUsd:160});
    expect(row.payments[0]).toMatchObject({usd:36.75,rateSource:"saved"});
  });
  it("country admin never receives USD/rates in any nested voucher", () => {
    const r = reconcilePostedBill(bill({originalCurrency:"AED",vouchers:[voucher(),voucher({id:"p",journalId:"j2",role:"payment",debit:10,credit:10})]}),false);
    expect(r.rate).toBeNull(); expect(r.totalUsd).toBeNull(); expect(r.vouchers[0].debitRate).toBeNull();
    expect(r.payments[0].savedUsd).toBeNull(); expect(r.payments[0].usd).toBeNull();
    expect(r.vouchers[0].rateSource).toBeNull(); expect(r.vouchers[0].savedSnapshotVerified).toBe(false);
    expect(postedBillFigures(r)).toMatchObject({totalUsd:null,paidUsd:null,dueUsd:null});
  });
  it("unposted contract advance stays in payment history, excluded from posted bill total", () => {
    const r = reconcilePostedBill(bill({posted:false,originalCurrency:"AED",vouchers:[voucher({id:"p",role:"payment",kind:"advance",journalId:"j2",debit:10,credit:10})]}),true);
    expect(r.payments[0].local).toBe(10); expect(postedSummary([r],true).total).toBe(0);
  });
  it("overpayment or duplicate active payment source is flagged instead of silently clamped", () => {
    expect(reconcilePostedBill(bill({originalCurrency:"AED",vouchers:[voucher(),voucher({id:"p",journalId:"j2",role:"payment",debit:300000,credit:300000})]}),true).due).toBeNull();
    const p=voucher({id:"p",journalId:"j2",role:"payment",debit:100,credit:100});
    expect(reconcilePostedBill(bill({originalCurrency:"AED",vouchers:[voucher(),p,{...p,id:"p2"}]}),true).paid).toBeNull();
  });
});

describe("compact role-specific Daily Payment third card", () => {
  it("uses server scope, never guesses global from missing client details", () => {
    expect(paymentScopeCard(true,"all")).toBe("countries");
    expect(paymentScopeCard(false,"country")).toBe("branches");
    expect(paymentScopeCard(false,"countryBranch")).toBe("branch");
    expect(paymentScopeCard(false,"cityBranch")).toBe("branch");
    expect(paymentScopeCard(false,"none")).toBe("none");
  });
  it("groups only posted bills by distinct country or branch and does not invent USD for country administrators", () => {
    const a = reconcilePostedBill(bill({branchId:"dubai1",originalCurrency:"AED"}),true);
    const b = reconcilePostedBill(bill({id:"b2",branchId:"dubai2",originalCurrency:"AED"}),true);
    const advance = reconcilePostedBill(bill({id:"advance",posted:false,branchId:"dubai1",originalCurrency:"AED",vouchers:[voucher({id:"p",role:"payment",kind:"advance",journalId:"j2",debit:10,credit:10})]}),true);
    const countries = paymentScopeGroups([a,b,advance],"countries");
    expect(countries).toHaveLength(1);
    expect(countries[0]).toMatchObject({count:2,currency:"USD"});
    const branches = paymentScopeGroups([a,b,advance],"branches");
    expect(branches).toHaveLength(2);
    expect(branches[0]).toMatchObject({count:1,currency:"AED",total:278522.73});
    expect(paymentScopeGroups([a],"branch")).toEqual([]);
  });
});

describe("existing payment rows match authoritative posted register",()=>{
  it("does not show a cached credit bill as paid and projects its original/final balance without applying today's rate",()=>{
    const row = reconcilePostedBill(bill(),true);
    expect(verifiedBillStatus(row)).toBe("unpaid");
    expect(postedBillFigures(row)).toMatchObject({currency:"AED",originalCurrency:"PKR",total:278522.73,paid:0,due:278522.73,dueOriginal:22059000,paidOriginal:0});
    expect(postedBillFigures(undefined)).toMatchObject({status:"review",paid:null,due:null,total:null});
  });
  it("keeps bill identifiers source-specific and does not cut summaries off at the old 200 / 500 limits",()=>{
    const rows = Array.from({length:1201},(_,i)=>reconcilePostedBill(bill({id:"b"+i,originalCurrency:"AED",originalTotal:100,vouchers:[voucher({debit:100,credit:100,rate:4,savedUsd:25})]}),true));
    const local = reconcilePostedBill(bill({id:"b0",source:"local",originalCurrency:"AED",originalTotal:100,vouchers:[voucher({debit:100,credit:100,rate:4,savedUsd:25})]}),true);
    const index=postedBillIndex([...rows,local]);
    expect(index.size).toBe(1202);
    expect(index.get(postedBillKey("b0","local"))?.source).toBe("local");
    expect(postedSummary([...index.values()],true)).toMatchObject({total:30050,paid:0,due:30050});
  });
});
