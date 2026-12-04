import { describe, expect, it } from "vitest";
import { canViewSalesFx, redactSalesFx, redactSalesFxRows } from "@/lib/sales/fx-visibility";

const s = (p: any) => ({ isSuperAdmin: false, canViewFinancials: false, operationalDomains: ["business"], ...p });
const row = { id: "o1", order_total: 100, exchange_rate: 3.675, total_goods_usd: 27, form_data: JSON.stringify({ exchangeRate: 3.675, form: { totalGoodsUsd: 27, note: "keep" } }) };

describe("sales USD / exchange-rate visibility", () => {
  it("Super Admin and financial Country/Branch Admins see it", () => {
    expect(canViewSalesFx(s({ isSuperAdmin: true }))).toBe(true);
    expect(canViewSalesFx(s({ canViewFinancials: true }))).toBe(true);
  });
  it("no financial access, or Shipping-only login, never sees it", () => {
    expect(canViewSalesFx(s({}))).toBe(false);
    expect(canViewSalesFx(s({ canViewFinancials: true, operationalDomains: ["shipping"] }))).toBe(false);
  });
  it("redaction removes columns and nested form keys, keeps the rest", () => {
    const out: any = redactSalesFx(row, false);
    expect(out.exchange_rate).toBeUndefined();
    expect(out.total_goods_usd).toBeUndefined();
    expect(out.order_total).toBe(100);
    expect(out.form_data.exchangeRate).toBeUndefined();
    expect(out.form_data.form.totalGoodsUsd).toBeUndefined();
    expect(out.form_data.form.note).toBe("keep");
    expect(redactSalesFx(row, true)).toBe(row);
    expect(redactSalesFxRows([row], true)[0]).toBe(row);
  });
});
