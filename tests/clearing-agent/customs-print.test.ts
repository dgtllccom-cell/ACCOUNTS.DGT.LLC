import { describe, expect, it } from "vitest";
import { customsWorks } from "@/lib/clearing/customs-entries";
import { customsDocument } from "@/lib/reports/order-bill-print";

describe("print of a customs entry", () => {
  it("carries what the agent wrote, the charges and the letterhead", () => {
    const order = { order_no: "O-1", customer_name: "Cust", loading_country_name: "Pakistan", receiving_country_name: "UAE", loading_customs_handled_by: "external_agent", loading_customs_agent_account_id: "a", loading_customs_agent_account_name: "Agent", receiving_customs_required: false, goods_items: [] };
    const doc = customsDocument("en", order, customsWorks(order)[0], { declarationNo: "GD-7", station: "Chaman", value: "9500", duty: "120", otherCharges: "45", currency: "AED", remarks: "Note" }, { legalName: "DAMAAN GENERAL TRADING L.L.C" } as never);
    const value = (label: string) => doc.fields?.find((f) => f.label === label)?.value;
    expect([doc.title, doc.company?.name, value("Declaration No. (GD)"), value("Customs Station"), value("Declared Value")]).toEqual(["Export Customs Entry", "DAMAAN GENERAL TRADING L.L.C", "GD-7", "Chaman", "9,500.00 AED"]);
    expect(doc.rows!.map((r) => r.a)).toEqual(["120.00", "45.00"]); expect(doc.foot?.a).toBe("165.00"); expect(doc.notes?.text).toBe("Note");
  });
});
