// @vitest-environment node
import { describe, expect, it } from "vitest";
import { billLocalValue, billOpenShare, billUsd, classifyCashBank, convert, rateMap, toUsd } from "@/lib/dashboard/money";
import fs from "node:fs";

const rates = rateMap([{ currency: "AED", rate: 3.675 }, { currency: "PKR", rate: 280 }]);

describe("dashboard money helpers", () => {
  it("AE-001-0063: INR bill whose total_goods_usd was saved unconverted is valued from its AED local value", () => {
    // stored: purchase_currency INR, exchange_rate 0.0418, total_goods_original 374,440,000, total_goods_local 15,651,592 (AED),
    // total_goods_usd 374,440,000 (wrong), remaining_due 15,651,592 (local), nothing paid
    const b = billUsd({ totalGoodsLocal: 15651592, orderTotal: 15651592, totalGoodsOriginal: 374440000, remaining: 15651592, paid: 0, currency: "AED" }, rates);
    expect(b.local).toBe(15651592);
    expect(b.total).toBeCloseTo(15651592 / 3.675, 2); // ≈ USD 4,258,936.60 — not 374,440,000
    expect(b.total!).toBeLessThan(4_300_000);
    expect(b.open).toBe(15651592); // fully open
    expect(b.openUsd).toBeCloseTo(4258936.6, 0);
  });

  it("remaining_due saved in the purchase currency gives the right open share (AE-001-0067, CNY)", () => {
    // original 3,801,600 CNY = remaining 2,851,200 + advance 950,400; local 1,940,336.64 AED
    const share = billOpenShare({ remaining: 2851200, paid: 950400, original: 3801600, local: 1940336.64 });
    expect(share).toBeCloseTo(0.75, 6);
    const b = billUsd({ totalGoodsLocal: 1940336.64, orderTotal: 1940336.64, totalGoodsOriginal: 3801600, remaining: 2851200, paid: 950400, currency: "AED" }, rates);
    expect(b.openUsd).toBeCloseTo((0.75 * 1940336.64) / 3.675, 2);
  });

  it("remaining saved in the local currency (USD bill, remaining = AED order total) is read as fully open", () => {
    expect(billOpenShare({ remaining: 10481100, paid: 0, original: 2852000, local: 10481100 })).toBe(1);
  });

  it("sales paid in the original currency (USD) against an AED total is fully paid, not 73% open", () => {
    expect(billOpenShare({ remaining: 0, paid: 906000, original: 906000, local: 3329550 })).toBe(0);
    expect(billOpenShare({ remaining: 52380, paid: 0, original: 52380, local: 192496.5 })).toBe(1);
  });

  it("falls back to total − paid when no remaining is saved, and never leaves 0..1", () => {
    expect(billOpenShare({ remaining: null, paid: 25, original: 100, local: 367.5 })).toBeCloseTo(0.75);
    expect(billOpenShare({ remaining: null, paid: 500, original: 100, local: 367.5 })).toBe(0);
    expect(billOpenShare({ remaining: 0, paid: 0, original: 0, local: 0 })).toBe(0);
  });

  it("local value = total_goods_local, else order_total", () => {
    expect(billLocalValue(15651592, 1)).toBe(15651592);
    expect(billLocalValue(0, 1234)).toBe(1234);
    expect(billLocalValue(null, null)).toBe(0);
  });

  it("converts through the Daily USD Rates and never guesses a missing rate", () => {
    expect(toUsd(3675, "AED", rates)).toBeCloseTo(1000);
    expect(toUsd(100, "usd", rates)).toBe(100);
    expect(toUsd(100, "INR", rates)).toBeNull();
    expect(convert(1000, "USD", "AED", rates)).toBeCloseTo(3675);
    expect(convert(2800, "PKR", "AED", rates)).toBeCloseTo(36.75);
    expect(convert(5, "AED", "AED", rates)).toBe(5);
    expect(convert(5, "INR", "AED", rates)).toBeNull();
  });

  it("finds real cash / bank accounts (category B/C, kind asset, no bank link) and splits bank vs cash", () => {
    expect(classifyCashBank({ category: "B/C", name: "Mashreq Bank", kind: "asset", bankId: null })).toBe("bank");
    expect(classifyCashBank({ category: "B/C", name: "Asmatullah Abdullah Credit Account (Islamic Bank)", kind: "asset" })).toBe("bank");
    expect(classifyCashBank({ category: "B/C", name: "Main Cash Box", kind: "asset" })).toBe("cash");
    expect(classifyCashBank({ category: "B/C", name: "میزان بینک", kind: "asset" })).toBe("bank");
    expect(classifyCashBank({ category: "B/C", name: "البنك الأهلي", kind: "asset" })).toBe("bank");
    expect(classifyCashBank({ category: "B", name: "Emirates NBD", kind: "asset" })).toBe("bank");
    expect(classifyCashBank({ category: "CASH", name: "Office", kind: "asset" })).toBe("cash");
    expect(classifyCashBank({ category: "AN", name: "x", kind: "asset", bankId: "b1" })).toBe("bank");
    expect(classifyCashBank({ category: "", name: "Cash in hand", kind: "asset" })).toBe("cash");
    expect(classifyCashBank({ category: "BK", name: "Treasury", kind: "asset" }, ["BK"])).toBe("cash");
  });

  it("does not count customers / suppliers / income accounts as cash or bank", () => {
    expect(classifyCashBank({ category: "C", name: "GOLDEN RISE TRADING L.L.C.", kind: "asset" })).toBeNull();
    expect(classifyCashBank({ category: "C", name: "Cash Customer", kind: "asset" }, ["C"])).toBeNull();
    expect(classifyCashBank({ category: "S", name: "Maxons General Trading Company", kind: "asset" })).toBeNull();
    expect(classifyCashBank({ category: "P/S", name: "Bank charges income", kind: "income" })).toBeNull();
    expect(classifyCashBank({ category: "B/C", name: "Mashreq Bank", kind: "expense" })).toBeNull();
  });

  it("no dashboard loader sums the stored total_goods_usd any more", () => {
    for (const f of ["super-admin-data.ts", "country-admin-data.ts", "branch-data.ts"]) {
      const src = fs.readFileSync(`lib/dashboard/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(src, f).not.toMatch(/sum\(\s*total_goods_usd/);
      expect(src, f).toMatch(/classifyCashBank/);
    }
  });
});
