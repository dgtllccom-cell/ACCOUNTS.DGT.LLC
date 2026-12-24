import { describe, it, expect } from "vitest";
import { postedEditWindowOpen, canEditPostedSalesBooking, isPostedEditCandidate, mergePostedFormData, paymentStateAfterEdit, postedEditBlockers } from "@/lib/sales/posted-booking-edit";

const goods = (over: Record<string, unknown> = {}) => ({ goodsId: "g1", goodsName: "Pistachio Kernel", qtyNo: 200, selectedLotId: "lot1", stockLotNo: "LOT-1", warehouseId: "w1", saleSource: "lot", coursePrice: 85, totalAmount: 170000, ...over });
const posted = (over: Record<string, unknown> = {}) => ({
  id: "o1", ledger_posting_status: "posted", sales_status: "Transferred", order_total: 178500, paid_amount: 0, quantity: 200,
  customer_account_id: "c1", customer_ledger_id: null, country_id: "ae", country_branch_id: "m1", city_branch_id: "d1", sales_order_no: "SO-1", currency_code: "AED",
  form_data: { form: { customerAccountId: "c1", salesAccountId: "s1", transferAudit: { by: "x" }, isTransferred: true }, goodsEntries: [goods()], workflow: { transferStatus: "transferred" } },
  ...over,
});

describe("editing a posted sales bill", () => {
  it("only super admin, admin and country admin may edit after posting", () => {
    expect(canEditPostedSalesBooking({ isSuperAdmin: true })).toBe(true);
    expect(canEditPostedSalesBooking({ roles: ["country_admin"] })).toBe(true);
    expect(canEditPostedSalesBooking({ roles: ["city_branch_admin"] })).toBe(false);
    expect(canEditPostedSalesBooking({ roles: [] })).toBe(false);
  });

  it("a cancelled or unposted bill is not a posted-edit case", () => {
    expect(isPostedEditCandidate(posted())).toBe(true);
    expect(isPostedEditCandidate(posted({ ledger_posting_status: "unposted" }))).toBe(false);
    expect(isPostedEditCandidate(posted({ sales_status: "Cancelled" }))).toBe(false);
  });

  it("allows a price change with the same accounts, scope and stock", () => {
    const body = { orderTotal: 189000, formData: { form: { customerAccountId: "c1", salesAccountId: "s1" }, goodsEntries: [goods({ coursePrice: 90, totalAmount: 180000 })] } };
    expect(postedEditBlockers(posted(), body)).toEqual([]);
  });

  it("blocks what would need stock or an account to move", () => {
    expect(postedEditBlockers(posted(), { customerAccountId: "c2" })).toContain("ACCOUNT");
    expect(postedEditBlockers(posted(), { countryBranchId: "m2" })).toContain("SCOPE");
    expect(postedEditBlockers(posted(), { salesOrderNo: "SO-9" })).toContain("NUMBER");
    expect(postedEditBlockers(posted(), { formData: { goodsEntries: [goods({ qtyNo: 150 })] } })).toContain("STOCK");
    expect(postedEditBlockers(posted(), { formData: { goodsEntries: [goods({ selectedLotId: "lot2" })] } })).toContain("STOCK");
    expect(postedEditBlockers(posted(), { formData: { goodsEntries: [goods(), goods()] } })).toContain("STOCK");
  });

  it("lets the quantity of a line sold off a purchase booking change: no stock moved for it", () => {
    const line = (over: Record<string, unknown> = {}) => ({ goodsId: "g1", goodsName: "Black Matpe", qtyNo: 580, saleSource: "booking", coursePrice: 1000, totalAmount: 29000, ...over });
    const order = posted({ quantity: 580, form_data: { form: { customerAccountId: "c1" }, goodsEntries: [line()] } });
    expect(postedEditBlockers(order, { quantity: 1080, orderTotal: 198450, formData: { goodsEntries: [line({ qtyNo: 1080, totalAmount: 54000 })] } })).toEqual([]);
    expect(postedEditBlockers(order, { formData: { goodsEntries: [line({ goodsName: "Other" })] } })).toContain("STOCK");
    expect(postedEditBlockers(order, { formData: { goodsEntries: [line({ saleSource: "warehouse", qtyNo: 1080 })] } })).toContain("STOCK");
    expect(postedEditBlockers(order, { formData: { goodsEntries: [line(), line()] } })).toContain("STOCK");
  });

  it("blocks a total below what was already received", () => {
    expect(postedEditBlockers(posted({ paid_amount: 100000 }), { orderTotal: 90000 })).toContain("PAID_ABOVE_TOTAL");
    expect(postedEditBlockers(posted({ paid_amount: 100000 }), { orderTotal: 150000 })).toEqual([]);
  });

  it("keeps every transfer trace when the screen sends the form back without it", () => {
    const merged = mergePostedFormData(posted().form_data, { form: { customerAccountId: "c1", remarks: "new", isTransferred: false }, goodsEntries: [goods()], workflow: {} });
    expect(merged.form.remarks).toBe("new");
    expect(merged.form.transferAudit).toEqual({ by: "x" });
    expect(merged.form.isTransferred).toBe(true);
    expect(merged.workflow).toEqual({ transferStatus: "transferred" });
  });

  it("recomputes what is still owed and the payment state", () => {
    expect(paymentStateAfterEdit(189000, 0)).toEqual({ remaining: 189000, status: "pending" });
    expect(paymentStateAfterEdit(189000, 100000)).toEqual({ remaining: 89000, status: "partial" });
    expect(paymentStateAfterEdit(100000, 100000)).toEqual({ remaining: 0, status: "completed" });
  });

  it("a country admin may edit only within 2 days of posting; admin and super admin any time", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    const recent = { transfer_date: "2026-12-23T12:00:00Z" };
    const old = { transfer_date: "2026-12-20T12:00:00Z" };
    expect(postedEditWindowOpen({ roles: ["country_admin"] }, recent, now)).toBe(true);
    expect(postedEditWindowOpen({ roles: ["country_admin"] }, old, now)).toBe(false);
    expect(postedEditWindowOpen({ roles: ["admin"] }, { transfer_date: "2025-01-01T00:00:00Z" }, now)).toBe(true);
    expect(postedEditWindowOpen({ isSuperAdmin: true }, old, now)).toBe(true);
  });
});
