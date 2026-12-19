import { describe, it, expect, vi } from "vitest";
import { matchCustomerByPhone } from "@/lib/whatsapp/customer-match";

function db(rows: unknown[]) {
  const query: any = { limit: async () => ({ data: rows }) };
  query.select = query.or = query.is = () => query;
  query.eq = vi.fn(() => query);
  return { from: () => query, query };
}

describe("WhatsApp number to ERP customer", () => {
  it("finds a number saved in local form, in any country for the company-wide number", async () => {
    const d = db([{ id: "1", customer_name: "A", mobile: "054 481 6664", whatsapp: null }]);
    expect(await matchCustomerByPhone(d, "+971544816664", null)).toEqual({ id: "1", customer_name: "A" });
    expect(d.query.eq).not.toHaveBeenCalled();
  });

  it("links nobody when two customers share the number or the digits are only similar", async () => {
    const two = [{ id: "1", customer_name: "A", mobile: "+971544816664" }, { id: "2", customer_name: "B", whatsapp: "0544816664" }];
    expect(await matchCustomerByPhone(db(two), "+971544816664", "ae")).toBeNull();
    expect(await matchCustomerByPhone(db([{ id: "3", customer_name: "C", mobile: "5448166640" }]), "+971544816664", "ae")).toBeNull();
  });
});
